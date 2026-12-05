import { Router } from 'express';
import { config } from '../config.js';
import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { RESCUED_OUTCOMES } from '../models/constants.js';

const router = Router();

const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

/**
 * Anonymous, aggregate-only numbers for the public impact page.
 * Never returns names, contact details or coordinates.
 */
router.get('/impact', async (_req, res, next) => {
  try {
    const feedbackAgg = await Incident.aggregate([
      { $match: { 'feedback.rating': { $gt: 0 } } },
      { $group: { _id: null, n: { $sum: 1 }, avg: { $avg: '$feedback.rating' } } },
    ]);

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
    sixMonthsAgo.setHours(0, 0, 0, 0);

    const [totals, speed, bySpecies, byMonth, responders] = await Promise.all([
      Incident.aggregate([
        {
          $group: {
            _id: null,
            reports: { $sum: 1 },
            closed: { $sum: { $cond: [{ $eq: ['$status', 'closed'] }, 1, 0] } },
            rescued: { $sum: { $cond: [{ $in: ['$outcome', RESCUED_OUTCOMES] }, 1, 0] } },
            critical: { $sum: { $cond: [{ $eq: ['$triage.severity', 'critical'] }, 1, 0] } },
            unattended: {
              $sum: { $cond: [{ $and: [{ $eq: ['$needsAdmin', true] }, { $eq: ['$assignedTo', null] }] }, 1, 0] },
            },
          },
        },
      ]),
      Incident.aggregate([
        { $match: { acceptedAt: { $ne: null } } },
        {
          $group: {
            _id: null,
            n: { $sum: 1 },
            avgAcceptMs: { $avg: { $subtract: ['$acceptedAt', '$createdAt'] } },
            avgCloseMs: {
              $avg: { $cond: [{ $ne: ['$closedAt', null] }, { $subtract: ['$closedAt', '$createdAt'] }, null] },
            },
          },
        },
      ]),
      Incident.aggregate([{ $group: { _id: '$species', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      Incident.aggregate([
        { $match: { createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            reports: { $sum: 1 },
            rescued: { $sum: { $cond: [{ $in: ['$outcome', RESCUED_OUTCOMES] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      User.aggregate([
        { $match: { role: { $in: ['rescuer', 'vet'] }, verified: true } },
        { $group: { _id: '$role', count: { $sum: 1 } } },
      ]),
    ]);

    const t = totals[0] || { reports: 0, closed: 0, rescued: 0, critical: 0, unattended: 0 };
    const s = speed[0];
    const roleCount = Object.fromEntries(responders.map((r) => [r._id, r.count]));

    res.json({
      reports: t.reports,
      closed: t.closed,
      rescued: t.rescued,
      critical: t.critical,
      unattended: t.unattended,
      // share of CLOSED cases where the animal was saved
      rescueRatePercent: t.closed ? round1((t.rescued / t.closed) * 100) : null,
      avgMinutesToAccept: s ? round1(s.avgAcceptMs / 60000) : null,
      avgMinutesToClose: s?.avgCloseMs ? round1(s.avgCloseMs / 60000) : null,
      feedbackCount: feedbackAgg[0]?.n || 0,
      avgRating: feedbackAgg[0] ? round1(feedbackAgg[0].avg) : null,
      verifiedRescuers: roleCount.rescuer || 0,
      verifiedVets: roleCount.vet || 0,
      bySpecies: bySpecies.map((x) => ({ species: x._id, count: x.count })),
      byMonth: byMonth.map((x) => ({ month: x._id, reports: x.reports, rescued: x.rescued })),
    });
  } catch (err) {
    next(err);
  }
});

/** Public Firebase Web App config used by the PWA client to subscribe for FCM alerts. */
router.get('/push-config', (_req, res) => {
  const { serviceAccount, webConfig, vapidKey } = config.notify.fcm;
  const configured = Boolean(
    serviceAccount &&
      webConfig.apiKey &&
      webConfig.projectId &&
      webConfig.messagingSenderId &&
      webConfig.appId &&
      vapidKey
  );
  res.json({
    configured,
    firebaseConfig: configured ? webConfig : null,
    vapidKey: configured ? vapidKey : null,
  });
});

export default router;
