import { Router } from 'express';
import { FieldLogEntry, LOG_TYPES } from '../models/FieldLogEntry.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { assertRealImage, discardUpload, discardUploadByUrl, singlePhoto } from '../middleware/upload.js';
import { asyncHandler, notFound } from '../utils/errors.js';
import { paginate, parsePagination } from '../utils/pagination.js';
import { Validator, requireObjectId } from '../utils/validate.js';

// Dated record of field visits, surveys, interviews, meetings and pilots.
// Admin only: this is the team's own evidence log, not public data.
const router = Router();
router.use(requireAuth, requireRole('admin'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const v = new Validator();
    const type = v.enum(req.query.type, 'type', LOG_TYPES);
    const from = v.date(req.query.from, 'from', { label: 'From date' });
    const to = v.date(req.query.to, 'to', { label: 'To date' });
    if (from && to && from > to) v.fail('from', 'From date must be on or before the To date');
    v.done();

    const filter = {};
    if (type) filter.type = type;
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = new Date(to.getTime() + 86_399_999); // include the whole end day
    }

    const [{ items, meta }, byType] = await Promise.all([
      paginate(FieldLogEntry, filter, pg, { sort: { date: -1 } }),
      FieldLogEntry.aggregate([{ $group: { _id: '$type', count: { $sum: 1 }, people: { $sum: '$peopleReached' } } }]),
    ]);
    res.json({
      entries: items,
      pagination: meta,
      totals: Object.fromEntries(byType.map((t) => [t._id, { entries: t.count, peopleReached: t.people || 0 }])),
    });
  })
);

router.post(
  '/',
  singlePhoto('photo'),
  asyncHandler(async (req, res) => {
    let keepFile = false;
    try {
      const b = req.body || {};
      const v = new Validator();
      const date = v.date(b.date, 'date', { required: true, label: 'Date', notFuture: true });
      const type = v.enum(b.type, 'type', LOG_TYPES, { required: true, label: 'Type' });
      const place = v.str(b.place, 'place', { label: 'Place', max: 120 });
      const summary = v.str(b.summary, 'summary', { required: true, min: 5, max: 1000, label: 'What was done' });
      const people = v.num(b.peopleReached, 'peopleReached', { min: 0, max: 100000, int: true, label: 'People reached' });

      // Team members arrive as one comma-separated string from the form.
      let members;
      if (b.members !== undefined && b.members !== '') {
        if (typeof b.members !== 'string') v.fail('members', 'Members must be a comma-separated list of names');
        else {
          members = b.members.split(',').map((m) => m.trim()).filter(Boolean);
          if (members.length > 10) v.fail('members', 'List at most 10 team members');
          else if (members.some((m) => m.length > 80)) v.fail('members', 'Each name must be at most 80 characters');
        }
      }
      v.done();

      await assertRealImage(req.file);
      const entry = await FieldLogEntry.create({
        date,
        type,
        place,
        summary,
        members,
        peopleReached: people,
        photoUrl: req.file ? `/uploads/${req.file.filename}` : undefined,
        createdBy: req.user._id,
      });
      keepFile = true;
      res.status(201).json({ entry });
    } finally {
      if (!keepFile) discardUpload(req.file);
    }
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);
    const entry = await FieldLogEntry.findByIdAndDelete(req.params.id);
    if (!entry) throw notFound('Log entry not found. It may already have been deleted.');
    discardUploadByUrl(entry.photoUrl);
    res.json({ ok: true });
  })
);

export default router;
