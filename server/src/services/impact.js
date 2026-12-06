import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { RESCUED_OUTCOMES } from '../models/constants.js';

const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

export async function aggregateImpact(match = {}) {
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
  sixMonthsAgo.setHours(0, 0, 0, 0);

  const hasMatch = Object.keys(match).length > 0;
  const baseStage = hasMatch ? [{ $match: match }] : [];

  const [totals, speed, feedbackAgg, bySpecies, byMonth] = await Promise.all([
    Incident.aggregate([
      ...baseStage,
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
      ...baseStage,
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
    Incident.aggregate([
      ...baseStage,
      { $match: { 'feedback.rating': { $gt: 0 } } },
      { $group: { _id: null, n: { $sum: 1 }, avg: { $avg: '$feedback.rating' } } },
    ]),
    Incident.aggregate([
      ...baseStage,
      { $group: { _id: '$species', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Incident.aggregate([
      ...baseStage,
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
  ]);

  const t = totals[0] || { reports: 0, closed: 0, rescued: 0, critical: 0, unattended: 0 };
  const s = speed[0];

  return {
    reports: t.reports,
    closed: t.closed,
    rescued: t.rescued,
    critical: t.critical,
    unattended: t.unattended,
    rescueRatePercent: t.closed ? round1((t.rescued / t.closed) * 100) : null,
    avgMinutesToAccept: s ? round1(s.avgAcceptMs / 60000) : null,
    avgMinutesToClose: s?.avgCloseMs ? round1(s.avgCloseMs / 60000) : null,
    feedbackCount: feedbackAgg[0]?.n || 0,
    avgRating: feedbackAgg[0] ? round1(feedbackAgg[0].avg) : null,
    bySpecies: bySpecies.map((x) => ({ species: x._id, count: x.count })),
    byMonth: byMonth.map((x) => ({ month: x._id, reports: x.reports, rescued: x.rescued })),
  };
}

export async function getResponderCounts() {
  const responders = await User.aggregate([
    { $match: { role: { $in: ['rescuer', 'vet'] }, verified: true } },
    { $group: { _id: '$role', count: { $sum: 1 } } },
  ]);
  const roleCount = Object.fromEntries(responders.map((r) => [r._id, r.count]));
  return {
    verifiedRescuers: roleCount.rescuer || 0,
    verifiedVets: roleCount.vet || 0,
  };
}
