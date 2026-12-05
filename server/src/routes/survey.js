import { Router } from 'express';
import { SurveyResponse } from '../models/SurveyResponse.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { GROUPS, MODES, QUESTIONS } from '../survey/questions.js';
import { summarize, toCsv, validateAnswers } from '../survey/logic.js';
import { asyncHandler, notFound, validationError } from '../utils/errors.js';
import { paginate, parsePagination } from '../utils/pagination.js';
import { Validator, requireObjectId } from '../utils/validate.js';

const router = Router();

// Generous limit: a team member may enter many paper forms from one network.
const submitLimiter = rateLimit({ windowMs: 60 * 60_000, max: 200 });

const GROUP_IDS = GROUPS.map((g) => g.id);

router.get('/questions', (_req, res) => {
  res.json({ groups: GROUPS, questions: QUESTIONS, modes: MODES });
});

router.post(
  '/',
  submitLimiter,
  asyncHandler(async (req, res) => {
    const b = req.body || {};
    const v = new Validator();

    if (b.consent !== true) {
      v.fail('consent', 'Consent is required before a response can be recorded');
    }
    const group = v.enum(b.group, 'group', GROUP_IDS, { required: true, label: 'Respondent group' });
    const area = v.str(b.area, 'area', { label: 'Area', max: 120 });
    const collectedBy = v.str(b.collectedBy, 'collectedBy', { label: 'Collected by', max: 80 });
    const mode = v.enum(b.mode, 'mode', MODES, { label: 'Mode' }) ?? 'in_person';
    const surveyDate = v.date(b.surveyDate, 'surveyDate', { label: 'Survey date', notFuture: true }) ?? new Date();
    if (b.answers !== undefined && (typeof b.answers !== 'object' || b.answers === null || Array.isArray(b.answers))) {
      v.fail('answers', 'Answers must be an object');
    }
    v.done();

    // Per-question problems are reported against the question id so the form can mark them.
    const { clean, errors } = validateAnswers(group, b.answers);
    if (errors.length) {
      throw validationError(errors.map((e) => ({ field: 'answers', message: e })));
    }

    await SurveyResponse.create({ group, consent: true, area, mode, collectedBy, surveyDate, answers: clean });
    res.status(201).json({ ok: true });
  })
);

// ---- admin only ------------------------------------------------------------
const admin = [requireAuth, requireRole('admin')];

router.get(
  '/summary',
  ...admin,
  asyncHandler(async (req, res) => {
    const v = new Validator();
    const group = v.enum(req.query.group, 'group', GROUP_IDS);
    v.done();

    const responses = await SurveyResponse.find(group ? { group } : {}).sort({ createdAt: -1 }).lean();

    const byDay = {};
    const byArea = {};
    for (const r of responses) {
      const day = new Date(r.surveyDate || r.createdAt).toISOString().slice(0, 10);
      byDay[day] = (byDay[day] || 0) + 1;
      const area = r.area?.trim() || 'Not stated';
      byArea[area] = (byArea[area] || 0) + 1;
    }
    res.json({ ...summarize(responses), byDay, byArea });
  })
);

// Raw responses, newest first, so data-entry mistakes can be found and removed.
router.get(
  '/responses',
  ...admin,
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const v = new Validator();
    const group = v.enum(req.query.group, 'group', GROUP_IDS);
    v.done();

    const { items, meta } = await paginate(SurveyResponse, group ? { group } : {}, pg, { sort: { surveyDate: -1 } });
    res.json({
      responses: items.map((r) => ({
        _id: r._id,
        group: r.group,
        area: r.area,
        mode: r.mode,
        collectedBy: r.collectedBy,
        surveyDate: r.surveyDate,
        createdAt: r.createdAt,
        answered: Object.keys(r.answers || {}).length,
      })),
      pagination: meta,
    });
  })
);

router.delete(
  '/responses/:id',
  ...admin,
  asyncHandler(async (req, res) => {
    requireObjectId(req.params.id);
    const removed = await SurveyResponse.findByIdAndDelete(req.params.id);
    if (!removed) throw notFound('Response not found. It may already have been deleted.');
    res.json({ ok: true });
  })
);

router.get(
  '/export.csv',
  ...admin,
  asyncHandler(async (_req, res) => {
    const responses = await SurveyResponse.find().sort({ createdAt: 1 }).lean();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="field-survey-responses.csv"');
    res.send('﻿' + toCsv(responses)); // BOM so Excel reads UTF-8 (Kannada etc.)
  })
);

export default router;
