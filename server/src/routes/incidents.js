import { Router } from 'express';
import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { OUTCOMES, OPEN_STATUSES, RESCUED_OUTCOMES, SPECIES } from '../models/constants.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { assertRealImage, discardUpload, singlePhoto } from '../middleware/upload.js';
import { stripFileMetadata } from '../utils/stripMetadata.js';
import { approximate, haversineKm, toPoint } from '../utils/geo.js';
import { asyncHandler, conflict, forbidden, notFound, validationError } from '../utils/errors.js';
import { paginate, parsePagination } from '../utils/pagination.js';
import { Validator, requireObjectId } from '../utils/validate.js';
import { analyzePhoto, triage } from '../services/triage.js';
import { dispatchRound, dispatchVetHandover } from '../services/dispatch.js';

const router = Router();

const TRACKING_CODE_RE = /^[A-F0-9]{10}$/;

const reportLimiter = rateLimit({
  windowMs: 60 * 60_000,
  max: 15,
  message: 'Too many reports from this network. If this is an emergency, call your local wildlife helpline.',
});
const feedbackLimiter = rateLimit({ windowMs: 60 * 60_000, max: 20 });
const analyzeLimiter = rateLimit({
  windowMs: 60 * 60_000,
  max: 30,
  message: 'Too many photo analysis requests. You can still submit your report directly.',
});

// ---------------------------------------------------------------- public ---

// Analyze a photo before submission so the portal can auto-detect species,
// injury severity, danger warnings, and immediate bystander advice.
router.post(
  '/analyze-photo',
  analyzeLimiter,
  singlePhoto('photo'),
  asyncHandler(async (req, res) => {
    try {
      if (!req.file) {
        throw validationError([{ field: 'photo', message: 'Please take or upload a photo to analyze' }]);
      }
      const v = new Validator();
      const description = v.str(req.body?.description, 'description', { label: 'Description', max: 2000 }) ?? '';
      v.done();

      await assertRealImage(req.file);
      await stripFileMetadata(req.file);

      try {
        const result = await analyzePhoto({ photoPath: req.file.path, description });
        res.json(result);
      } catch (err) {
        console.warn(`[${req.id}] AI photo analysis failed:`, err.message);
        res.json({
          available: false,
          reason: 'AI photo analysis is temporarily unavailable. Please choose the animal type and describe what you see.',
        });
      }
    } finally {
      discardUpload(req.file);
    }
  })
);

// Anyone can report — no account needed in an emergency (logged-in users get personal impact credit).
router.post(
  '/',
  reportLimiter,
  optionalAuth,
  singlePhoto('photo'),
  asyncHandler(async (req, res) => {
    let keepFile = false;
    try {
      const b = req.body || {};
      const v = new Validator();

      const species = v.enum(b.species, 'species', SPECIES, { required: true, label: 'Animal type' });
      const description = v.str(b.description, 'description', { label: 'Description', max: 2000 }) ?? '';
      const address = v.str(b.address, 'address', { label: 'Landmark', max: 300 });
      const clientReportId = v.str(b.clientReportId, 'clientReportId', { label: 'Client report ID', max: 80 });
      const loc = v.latlng(b.lat, b.lng);
      const shareContact = v.bool(b.shareContact, 'shareContact') ?? false;
      let reporterName;
      let reporterPhone;
      if (shareContact) {
        reporterName = v.name(b.reporterName, 'reporterName', { label: 'Name', required: false });
        reporterPhone = v.phone(b.reporterPhone, 'reporterPhone', { required: true });
      }
      // Triage needs something to work with.
      if (!req.file && description.length < 5) {
        v.fail('description', 'Add a short description (at least 5 characters) or a photo');
      }
      v.done();

      if (clientReportId) {
        const existing = await Incident.findOne({ clientReportId }).select('trackingCode triage');
        if (existing) {
          return res.status(200).json({
            trackingCode: existing.trackingCode,
            triage: existing.triage,
            respondersAlerted: 0,
            duplicate: true,
          });
        }
      }

      await assertRealImage(req.file);
      await stripFileMetadata(req.file); // remove EXIF/GPS before the photo is stored or analysed

      const result = await triage({ species, description, photoPath: req.file?.path });

      // Contact details are kept only when the reporter explicitly agrees to
      // share them with the responder who accepts the case.
      let incident;
      try {
        incident = await Incident.create({
          clientReportId: clientReportId || undefined,
          reporter: shareContact
            ? { name: reporterName, phone: reporterPhone, consentToShare: true }
            : { consentToShare: false },
          reporterUser: req.user?._id || null,
          species,
          description,
          photoUrl: req.file ? `/uploads/${req.file.filename}` : undefined,
          location: toPoint(loc.lat, loc.lng),
          address,
          triage: result,
          timeline: [{ status: 'reported', note: 'Report received and triaged' }],
        });
      } catch (err) {
        if (err?.code === 11000 && clientReportId) {
          const existing = await Incident.findOne({ clientReportId }).select('trackingCode triage');
          if (existing) {
            return res.status(200).json({
              trackingCode: existing.trackingCode,
              triage: existing.triage,
              respondersAlerted: 0,
              duplicate: true,
            });
          }
        }
        throw err;
      }
      keepFile = true;

      // The report is already saved. If dispatch hiccups, the background loop
      // retries it, so the reporter still gets their tracking code.
      let notified = 0;
      try {
        notified = await dispatchRound(incident._id);
      } catch (err) {
        console.error(`[${req.id}] initial dispatch failed for ${incident.trackingCode}:`, err.message);
      }

      res.status(201).json({ trackingCode: incident.trackingCode, triage: result, respondersAlerted: notified });
    } finally {
      if (!keepFile) discardUpload(req.file);
    }
  })
);

// Reporter-facing status page. Never exposes phone numbers or exact coordinates.
router.get(
  '/track/:code',
  asyncHandler(async (req, res) => {
    const code = String(req.params.code).toUpperCase();
    if (!TRACKING_CODE_RE.test(code)) throw notFound('No report found for that code');

    const incident = await Incident.findOne({ trackingCode: code }).populate('assignedTo', 'name organization role');
    if (!incident) throw notFound('No report found for that code');

    res.json({
      trackingCode: incident.trackingCode,
      species: incident.species,
      description: incident.description,
      photoUrl: incident.photoUrl,
      status: incident.status,
      triage: incident.triage,
      approxLocation: approximate(incident.location.coordinates),
      address: incident.address,
      assignedTo: incident.assignedTo
        ? { name: incident.assignedTo.name, organization: incident.assignedTo.organization, role: incident.assignedTo.role }
        : null,
      needsAdmin: incident.needsAdmin,
      handoverRequested: Boolean(incident.handover?.requested),
      outcome: incident.outcome,
      feedback: incident.feedback?.rating ? { rating: incident.feedback.rating, comment: incident.feedback.comment } : null,
      canGiveFeedback: incident.status === 'closed' && !incident.feedback?.rating,
      timeline: incident.timeline,
      createdAt: incident.createdAt,
    });
  })
);

// The reporter rates how the case went once it is closed. One rating per report.
router.post(
  '/track/:code/feedback',
  feedbackLimiter,
  asyncHandler(async (req, res) => {
    const code = String(req.params.code).toUpperCase();
    if (!TRACKING_CODE_RE.test(code)) throw notFound('No report found for that code');

    const v = new Validator();
    const rating = v.num(req.body?.rating, 'rating', { required: true, int: true, min: 1, max: 5, label: 'Rating' });
    const comment = v.str(req.body?.comment, 'comment', { label: 'Comment', max: 500 });
    v.done();

    // Atomic: only the first rating on a closed case is accepted.
    const updated = await Incident.findOneAndUpdate(
      { trackingCode: code, status: 'closed', 'feedback.rating': { $exists: false } },
      { $set: { feedback: { rating, comment, at: new Date() } } },
      { new: true }
    );
    if (!updated) {
      const existing = await Incident.findOne({ trackingCode: code }).select('status feedback');
      if (!existing) throw notFound('No report found for that code');
      if (existing.status !== 'closed') throw conflict('Feedback opens once the case is closed', 'NOT_CLOSED');
      throw conflict('Feedback was already submitted for this report', 'ALREADY_SUBMITTED');
    }
    res.status(201).json({ ok: true });
  })
);

// ------------------------------------------------------------- responders ---

const responderOnly = [requireAuth, requireRole('rescuer', 'vet')];

/** Shape an incident for a responder; contact details only go to the assignee. */
function responderView(incident, me) {
  const o = incident.toObject();
  const mine = o.dispatches.find((d) => String(d.responder) === String(me._id));
  const isAssignee = o.assignedTo && String(o.assignedTo) === String(me._id);
  const distanceKm = me.location?.coordinates
    ? Math.round(haversineKm(o.location.coordinates, me.location.coordinates) * 10) / 10
    : mine?.distanceKm;

  return {
    _id: o._id,
    trackingCode: o.trackingCode,
    species: o.species,
    description: o.description,
    photoUrl: o.photoUrl,
    address: o.address,
    location: o.location,
    triage: o.triage,
    status: o.status,
    outcome: o.outcome,
    outcomeNote: o.outcomeNote,
    handover: o.handover,
    feedback: isAssignee ? o.feedback : undefined,
    timeline: o.timeline,
    createdAt: o.createdAt,
    distanceKm,
    isAssignee,
    myResponse: mine?.response,
    reporter: isAssignee ? o.reporter : undefined,
  };
}

// Alerts and active cases are naturally short; history is paginated.
router.get(
  '/mine',
  ...responderOnly,
  asyncHandler(async (req, res) => {
    const me = req.user;
    const pg = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50, pageKey: 'historyPage', limitKey: 'historyLimit' });

    const alertOrFilter = [
      {
        dispatches: { $elemMatch: { responder: me._id, response: 'pending' } },
        assignedTo: null,
        status: { $in: ['reported', 'dispatched'] },
      },
    ];
    if (me.role === 'vet') {
      alertOrFilter.push({
        dispatches: { $elemMatch: { responder: me._id, response: 'pending' } },
        'handover.requested': true,
        assignedTo: { $ne: me._id },
        status: { $in: ['accepted', 'in_treatment'] },
      });
    }

    const [alerts, active, history] = await Promise.all([
      Incident.find({ $or: alertOrFilter })
        .sort({ createdAt: -1 })
        .limit(50),
      Incident.find({ assignedTo: me._id, status: { $in: OPEN_STATUSES } }).sort({ createdAt: -1 }).limit(50),
      paginate(Incident, { assignedTo: me._id, status: { $nin: OPEN_STATUSES } }, pg),
      User.updateOne({ _id: me._id }, { $set: { lastActiveAt: new Date() } }).catch(() => {}),
    ]);

    res.json({
      alerts: alerts.map((i) => responderView(i, me)),
      active: active.map((i) => responderView(i, me)),
      history: history.items.map((i) => responderView(i, me)),
      historyPagination: history.meta,
    });
  })
);

// Responder-only printable rescue certificate data: strictly own closed cases, zero reporter PII.
router.get(
  '/my-certificate',
  ...responderOnly,
  asyncHandler(async (req, res) => {
    const cases = await Incident.find({ assignedTo: req.user._id, status: 'closed' })
      .select('trackingCode species triage.suspectedSpecies triage.severity outcome outcomeNote closedAt createdAt -_id')
      .sort({ closedAt: -1, createdAt: -1 })
      .limit(200)
      .lean();

    res.json({
      responder: {
        name: req.user.name,
        role: req.user.role,
        organization: req.user.organization,
        licenseNumber: req.user.licenseNumber,
        verified: req.user.verified,
        serviceRadiusKm: req.user.serviceRadiusKm,
        species: req.user.species,
        stats: req.user.stats,
      },
      cases,
    });
  })
);

router.post(
  '/:id/accept',
  ...responderOnly,
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);
    if (!req.user.verified) throw forbidden('Your licence has not been verified yet');

    // Atomic claim: either an unassigned alert OR a vet handover request.
    const now = new Date();
    let incident = await Incident.findOneAndUpdate(
      {
        _id: req.params.id,
        status: { $in: ['reported', 'dispatched'] },
        assignedTo: null,
        dispatches: { $elemMatch: { responder: req.user._id, response: 'pending' } },
      },
      {
        $set: { assignedTo: req.user._id, status: 'accepted', acceptedAt: now, needsAdmin: false },
        $push: { timeline: { at: now, status: 'accepted', note: `${req.user.name} accepted the case and is on the way` } },
      },
      { new: true }
    );

    if (!incident && req.user.role === 'vet') {
      const pendingMeta = await Incident.findById(req.params.id).select('handover');
      const fromName = pendingMeta?.handover?.requestedByName || 'previous responder';
      const reason = pendingMeta?.handover?.note ? ` — Reason: ${pendingMeta.handover.note}` : '';
      incident = await Incident.findOneAndUpdate(
        {
          _id: req.params.id,
          status: { $in: ['accepted', 'in_treatment'] },
          'handover.requested': true,
          assignedTo: { $ne: req.user._id },
          dispatches: { $elemMatch: { responder: req.user._id, response: 'pending' } },
        },
        {
          $set: {
            assignedTo: req.user._id,
            status: 'in_treatment',
            'handover.requested': false,
          },
          $push: {
            timeline: {
              at: now,
              status: 'in_treatment',
              note: `Handed over from ${fromName} to Dr. ${req.user.name}${reason}`,
            },
          },
        },
        { new: true }
      );
    }

    if (!incident) throw conflict('This case was already taken or is no longer open', 'CASE_TAKEN');
    res.json({ incident: responderView(incident, req.user) });
  })
);

// Assigned responder requests handover to a nearby verified veterinarian.
router.post(
  '/:id/handover',
  ...responderOnly,
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);
    const v = new Validator();
    const note = v.str(req.body?.note, 'note', { label: 'Handover note', max: 500 }) ?? '';
    v.done();

    const now = new Date();
    const incident = await Incident.findOneAndUpdate(
      { _id: req.params.id, assignedTo: req.user._id, status: { $in: ['accepted', 'in_treatment'] } },
      {
        $set: {
          handover: {
            requested: true,
            requestedBy: req.user._id,
            requestedByName: req.user.name,
            requestedAt: now,
            note,
          },
        },
        $push: {
          timeline: {
            at: now,
            status: 'in_treatment',
            note: `${req.user.name} requested vet handover${note ? `: ${note}` : ''}`,
          },
        },
      },
      { new: true }
    );
    if (!incident) throw conflict('Case not found or cannot be handed over right now', 'INVALID_TRANSITION');

    let vetsAlerted = 0;
    try {
      vetsAlerted = await dispatchVetHandover(incident._id, req.user._id);
    } catch (err) {
      console.error(`[${req.id}] vet handover dispatch failed:`, err.message);
    }
    const updated = await Incident.findById(incident._id);
    res.json({ incident: responderView(updated, req.user), vetsAlerted });
  })
);

router.post(
  '/:id/decline',
  ...responderOnly,
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);

    const incident = await Incident.findOneAndUpdate(
      {
        _id: req.params.id,
        $or: [{ assignedTo: null }, { 'handover.requested': true }],
        dispatches: { $elemMatch: { responder: req.user._id, response: 'pending' } },
      },
      { $set: { 'dispatches.$[d].response': 'declined', 'dispatches.$[d].respondedAt': new Date() } },
      { new: true, arrayFilters: [{ 'd.responder': req.user._id }] }
    );
    if (!incident) throw notFound('No pending alert found for you on this case');

    await User.updateOne({ _id: req.user._id }, { $inc: { 'stats.declined': 1 } });

    // Never reopen a handover case to everyone: only re-dispatch unassigned cases.
    if (!incident.dispatches.some((d) => d.response === 'pending')) {
      if (incident.assignedTo) {
        await Incident.updateOne(
          { _id: incident._id },
          {
            $set: { 'handover.requested': false },
            $push: {
              timeline: {
                at: new Date(),
                status: incident.status,
                note: 'Alerted vets declined handover — case stays with current responder',
              },
            },
          }
        );
      } else {
        try {
          await dispatchRound(incident._id);
        } catch (err) {
          console.error(`[${req.id}] re-dispatch after decline failed:`, err.message);
        }
      }
    }
    res.json({ ok: true });
  })
);

router.post(
  '/:id/status',
  ...responderOnly,
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);
    const v = new Validator();
    const status = v.enum(req.body?.status, 'status', ['in_treatment', 'closed'], { required: true, label: 'Status' });
    const outcome =
      status === 'closed'
        ? v.enum(req.body?.outcome, 'outcome', OUTCOMES, { required: true, label: 'Outcome' })
        : undefined;
    const note = v.str(req.body?.note, 'note', { label: 'Note', max: 1000 }) ?? '';
    v.done();

    const now = new Date();
    const set = { status };
    let timelineNote = note.slice(0, 300);
    if (status === 'in_treatment') timelineNote ||= 'Animal secured and receiving care';
    if (status === 'closed') {
      set.outcome = outcome;
      set.outcomeNote = note;
      set.closedAt = now;
      set['handover.requested'] = false;
      timelineNote ||= `Case closed: ${outcome.replaceAll('_', ' ')}`;
    }

    const allowedFrom = status === 'in_treatment' ? ['accepted'] : ['accepted', 'in_treatment'];
    const incident = await Incident.findOneAndUpdate(
      { _id: req.params.id, assignedTo: req.user._id, status: { $in: allowedFrom } },
      { $set: set, $push: { timeline: { at: now, status, note: timelineNote } } },
      { new: true }
    );
    if (!incident) throw conflict('This case was not found, or cannot move to that status', 'INVALID_TRANSITION');

    // Responder's rescue record is updated exactly once, when a case closes.
    if (status === 'closed') {
      const inc = { 'stats.attended': 1 };
      if (RESCUED_OUTCOMES.includes(outcome)) {
        inc['stats.rescued'] = 1;
        if (req.user.role === 'vet') inc['stats.treated'] = 1;
      }
      await User.updateOne({ _id: req.user._id }, { $inc: inc });
    }

    res.json({ incident: responderView(incident, req.user) });
  })
);

export default router;
