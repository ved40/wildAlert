import { Router } from 'express';
import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { HelplineConfig } from '../models/HelplineConfig.js';
import { OPEN_STATUSES, RESPONDER_ROLES, SEVERITIES, SPECIES, STATUSES } from '../models/constants.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, conflict, notFound, validationError } from '../utils/errors.js';
import { paginate, parsePagination } from '../utils/pagination.js';
import { Validator, escapeRegex, requireObjectId } from '../utils/validate.js';
import { dispatchRound } from '../services/dispatch.js';
import { getAllHelplines } from '../services/helplines.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const [byStatus, bySeverity, bySpecies, response, rescuedAgg, responders, needsAttention] = await Promise.all([
      Incident.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Incident.aggregate([{ $group: { _id: '$triage.severity', count: { $sum: 1 } } }]),
      Incident.aggregate([{ $group: { _id: '$species', count: { $sum: 1 } } }]),
      Incident.aggregate([
        { $match: { acceptedAt: { $ne: null } } },
        { $project: { ms: { $subtract: ['$acceptedAt', '$createdAt'] } } },
        { $group: { _id: null, avgMs: { $avg: '$ms' }, n: { $sum: 1 } } },
      ]),
      User.aggregate([{ $group: { _id: null, rescued: { $sum: '$stats.rescued' } } }]),
      User.aggregate([
        { $match: { role: { $in: RESPONDER_ROLES } } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            verified: { $sum: { $cond: ['$verified', 1, 0] } },
            available: { $sum: { $cond: [{ $and: ['$verified', '$available'] }, 1, 0] } },
          },
        },
      ]),
      Incident.countDocuments({ needsAdmin: true, status: { $in: ['reported', 'dispatched'] } }),
    ]);

    const toMap = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.count]));
    res.json({
      byStatus: toMap(byStatus),
      bySeverity: toMap(bySeverity),
      bySpecies: toMap(bySpecies),
      openCases: OPEN_STATUSES.reduce((n, s) => n + (toMap(byStatus)[s] || 0), 0),
      avgResponseMinutes: response[0] ? Math.round((response[0].avgMs / 60000) * 10) / 10 : null,
      totalRescued: rescuedAgg[0]?.rescued || 0,
      responders: responders[0] || { total: 0, verified: 0, available: 0 },
      needsAttention,
    });
  })
);

// Small, unpaginated payload for the live map: open cases and verified responders only.
router.get(
  '/map',
  asyncHandler(async (_req, res) => {
    const [incidents, responders] = await Promise.all([
      Incident.find({ status: { $in: OPEN_STATUSES } })
        .select('species status triage.severity location trackingCode')
        .sort({ createdAt: -1 })
        .limit(500)
        .lean(),
      User.find({ role: { $in: RESPONDER_ROLES }, verified: true, 'location.coordinates.0': { $exists: true } })
        .select('name role available location')
        .limit(500)
        .lean(),
    ]);
    res.json({ incidents, responders });
  })
);

router.get(
  '/incidents',
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const v = new Validator();
    const status = v.enum(req.query.status, 'status', STATUSES);
    const severity = v.enum(req.query.severity, 'severity', SEVERITIES);
    const species = v.enum(req.query.species, 'species', SPECIES);
    const needsAdmin = v.bool(req.query.needsAdmin, 'needsAdmin');
    const q = v.str(req.query.q, 'q', { max: 60, label: 'Search' });
    v.done();

    const filter = {};
    if (status) filter.status = status;
    if (severity) filter['triage.severity'] = severity;
    if (species) filter.species = species;
    if (needsAdmin !== undefined) filter.needsAdmin = needsAdmin;
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ trackingCode: new RegExp(`^${escapeRegex(q.toUpperCase())}`) }, { address: rx }, { description: rx }];
    }

    const { items, meta } = await paginate(Incident, filter, pg, { populate: { path: 'assignedTo', select: 'name role organization' } });
    res.json({ incidents: items, pagination: meta });
  })
);

router.post(
  '/incidents/:id/redispatch',
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);
    const incident = await Incident.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ['reported', 'dispatched'] }, assignedTo: null },
      {
        // Clearing the notified list lets previously declined responders be reconsidered.
        $set: { needsAdmin: false, dispatchRound: 0, dispatches: [] },
        $push: { timeline: { status: 'dispatched', note: 'Admin triggered a fresh dispatch' } },
      },
      { new: true }
    );
    if (!incident) throw conflict('This case is not open for dispatch', 'NOT_OPEN');
    const notified = await dispatchRound(incident._id);
    res.json({ notified });
  })
);

router.get(
  '/responders',
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const v = new Validator();
    const verified = v.bool(req.query.verified, 'verified');
    const available = v.bool(req.query.available, 'available');
    const role = v.enum(req.query.role, 'role', RESPONDER_ROLES);
    const q = v.str(req.query.q, 'q', { max: 60, label: 'Search' });
    v.done();

    const filter = { role: role || { $in: RESPONDER_ROLES } };
    if (verified !== undefined) filter.verified = verified;
    if (available !== undefined) filter.available = available;
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { email: rx }, { organization: rx }];
    }

    // Unverified first so new sign-ups are the first thing the admin sees.
    const { items, meta } = await paginate(User, filter, pg, { sort: { verified: 1, createdAt: -1 } });
    res.json({ responders: items.map((r) => r.toSafeJSON()), pagination: meta });
  })
);

router.patch(
  '/responders/:id/verify',
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);
    const v = new Validator();
    const verified = v.bool(req.body?.verified, 'verified', { required: true });
    v.done();

    const user = await User.findOneAndUpdate(
      { _id: req.params.id, role: { $in: RESPONDER_ROLES } },
      { $set: { verified } },
      { new: true }
    );
    if (!user) throw notFound('Responder not found');
    res.json({ responder: user.toSafeJSON() });
  })
);

router.get(
  '/helplines',
  asyncHandler(async (_req, res) => {
    const helplines = await getAllHelplines();
    res.json({ helplines });
  })
);

router.put(
  '/helplines',
  asyncHandler(async (req, res) => {
    const raw = req.body?.helplines;
    if (!Array.isArray(raw) || raw.length > 30) {
      throw validationError([{ field: 'helplines', message: 'Provide a list of up to 30 helpline entries' }]);
    }

    const entries = raw.map((item, idx) => {
      const v = new Validator();
      const region = v.str(item?.region, `helplines[${idx}].region`, { required: true, max: 80, label: 'Region' });
      const name = v.str(item?.name, `helplines[${idx}].name`, { required: true, max: 140, label: 'Helpline name' });
      const number = v.str(item?.number, `helplines[${idx}].number`, { required: true, max: 30, label: 'Phone number' });
      const note = v.str(item?.note, `helplines[${idx}].note`, { max: 240, label: 'Note' }) ?? '';
      const verifiedSource = v.str(item?.verifiedSource, `helplines[${idx}].verifiedSource`, { max: 160, label: 'Source' }) ?? '';
      const verified = v.bool(item?.verified, `helplines[${idx}].verified`) ?? false;
      if (number && !/^[+\d][\d\s-]{1,25}$/.test(number)) {
        v.fail(`helplines[${idx}].number`, 'Enter a valid helpline number');
      }
      let bounds = null;
      if (item?.bounds && typeof item.bounds === 'object') {
        const minLat = v.num(item.bounds.minLat, `helplines[${idx}].bounds.minLat`, { min: -90, max: 90, required: true });
        const maxLat = v.num(item.bounds.maxLat, `helplines[${idx}].bounds.maxLat`, { min: -90, max: 90, required: true });
        const minLng = v.num(item.bounds.minLng, `helplines[${idx}].bounds.minLng`, { min: -180, max: 180, required: true });
        const maxLng = v.num(item.bounds.maxLng, `helplines[${idx}].bounds.maxLng`, { min: -180, max: 180, required: true });
        bounds = { minLat, maxLat, minLng, maxLng };
      }
      v.done();
      return { region, name, number, note, verifiedSource, verified, bounds };
    });

    const doc = await HelplineConfig.findOneAndUpdate(
      { key: 'default' },
      { $set: { entries, updatedBy: req.user._id } },
      { new: true, upsert: true }
    );
    res.json({ helplines: doc.entries });
  })
);

export default router;
