import { config } from '../config.js';
import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { OPEN_STATUSES } from '../models/constants.js';
import { haversineKm } from '../utils/geo.js';
import { notifyResponder } from './notify.js';

const { initialRadiusKm, maxRadiusKm, batchSize, escalateAfterMinutes, maxRounds } = config.dispatch;

export const radiusForRound = (round) => Math.min(initialRadiusKm * 2 ** round, maxRadiusKm);

const IST_OFFSET_MIN = 330; // Asia/Kolkata (UTC+05:30)

/**
 * True if the responder has no active-hours restriction, if `severity === 'critical'`
 * with emergency override enabled, or if the current IST hour falls inside their window
 * (supports windows crossing midnight such as 22:00–06:00).
 */
export function isWithinSchedule(user, now = new Date(), severity = 'moderate') {
  const s = user?.schedule;
  if (!s?.enabled) return true;
  if (severity === 'critical' && s.allowCriticalOverride !== false) return true;

  const start = Number(s.startHour);
  const end = Number(s.endHour);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return true;

  const hour = new Date(now.getTime() + IST_OFFSET_MIN * 60_000).getUTCHours();
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end; // overnight window (e.g. 22:00 -> 06:00)
}

/**
 * "Last active" means the responder's most recent dashboard/API activity
 * (`lastActiveAt`, or initial `locationUpdatedAt` / `updatedAt`). Responders
 * inactive past `maxInactiveHours` (default 72 h) are skipped so stale devices
 * do not stall dispatch.
 */
export function isRecentlyActive(
  user,
  now = new Date(),
  maxInactiveHours = config.dispatch.staleActiveHours
) {
  if (!maxInactiveHours || maxInactiveHours <= 0) return true;
  const ref = user?.lastActiveAt || user?.locationUpdatedAt || user?.updatedAt;
  if (!ref) return true;
  const ageMs = now.getTime() - new Date(ref).getTime();
  return ageMs <= maxInactiveHours * 3_600_000;
}

/**
 * Nearest verified + available responders who handle this species, are within
 * their active schedule, haven't been notified yet, and whose radius covers the spot.
 */
export async function findCandidates(
  incident,
  radiusKm,
  alreadyNotified = [],
  { roles = ['rescuer', 'vet'], now = new Date() } = {}
) {
  const query = {
    role: { $in: roles },
    verified: true,
    available: true,
    _id: { $nin: alreadyNotified },
    location: {
      $nearSphere: {
        $geometry: { type: 'Point', coordinates: incident.location.coordinates },
        $maxDistance: radiusKm * 1000,
      },
    },
  };
  if (incident.species !== 'other') query.species = incident.species;

  // $nearSphere returns results ordered nearest-first.
  const found = await User.find(query).limit(50);

  return found
    .filter(
      (user) =>
        isWithinSchedule(user, now, incident.triage?.severity) &&
        isRecentlyActive(user, now)
    )
    .map((user) => ({
      user,
      distanceKm: haversineKm(incident.location.coordinates, user.location.coordinates),
    }))
    .filter((c) => c.distanceKm <= c.user.serviceRadiusKm)
    .slice(0, batchSize);
}

/** Notify the next batch of responders for an incident. Returns how many were notified. */
export async function dispatchRound(incidentId) {
  const incident = await Incident.findById(incidentId);
  if (!incident || !OPEN_STATUSES.includes(incident.status) || incident.assignedTo) return 0;

  const notifiedIds = incident.dispatches.map((d) => d.responder);

  // If nobody is in range at this radius, widen immediately instead of waiting
  // out a whole escalation window for an empty round.
  let round = incident.dispatchRound;
  let radius = radiusForRound(round);
  let candidates = await findCandidates(incident, radius, notifiedIds);
  while (!candidates.length && radius < maxRadiusKm && round + 1 < maxRounds) {
    round += 1;
    radius = radiusForRound(round);
    candidates = await findCandidates(incident, radius, notifiedIds);
  }

  const now = new Date();
  const update = {
    $set: { lastDispatchAt: now, dispatchRound: round + 1 },
  };

  if (candidates.length) {
    update.$push = {
      dispatches: {
        $each: candidates.map((c) => ({
          responder: c.user._id,
          round,
          distanceKm: Math.round(c.distanceKm * 10) / 10,
          notifiedAt: now,
        })),
      },
      timeline: {
        $each: [{
          at: now,
          status: 'dispatched',
          note: `Alerted ${candidates.length} nearby responder${candidates.length > 1 ? 's' : ''} (search radius ${radius} km)`,
        }],
      },
    };
    update.$set.status = 'dispatched';
  } else if (radius >= maxRadiusKm || round + 1 >= maxRounds) {
    update.$set.needsAdmin = true;
    update.$push = {
      timeline: { at: now, status: incident.status, note: 'No available responders found in range — flagged for admin' },
    };
  }

  await Incident.updateOne({ _id: incident._id }, update);
  await Promise.allSettled(candidates.map((c) => notifyResponder(c.user, incident, c.distanceKm)));
  return candidates.length;
}

/** Alert nearby verified vets when a field rescuer requests a medical handover. */
export async function dispatchVetHandover(incidentId, excludingUserId) {
  const incident = await Incident.findById(incidentId);
  if (!incident || !incident.handover?.requested) return 0;

  const already = [
    ...incident.dispatches.map((d) => d.responder),
    ...(excludingUserId ? [excludingUserId] : []),
  ];
  const candidates = await findCandidates(incident, maxRadiusKm, already, { roles: ['vet'] });
  if (!candidates.length) return 0;

  const now = new Date();
  await Incident.updateOne(
    { _id: incident._id },
    {
      $push: {
        dispatches: {
          $each: candidates.map((c) => ({
            responder: c.user._id,
            round: incident.dispatchRound,
            distanceKm: Math.round(c.distanceKm * 10) / 10,
            notifiedAt: now,
          })),
        },
        timeline: {
          $each: [{
            at: now,
            status: incident.status,
            note: `Vet handover requested — alerted ${candidates.length} nearby vet${candidates.length > 1 ? 's' : ''}`,
          }],
        },
      },
    }
  );
  await Promise.allSettled(candidates.map((c) => notifyResponder(c.user, incident, c.distanceKm)));
  return candidates.length;
}

/** Re-run dispatch for incidents nobody has accepted within the escalation window. */
export async function escalateStale() {
  const cutoff = new Date(Date.now() - escalateAfterMinutes * 60_000);
  const stale = await Incident.find({
    status: { $in: ['reported', 'dispatched'] },
    assignedTo: null,
    needsAdmin: false,
    dispatchRound: { $lt: maxRounds },
    $or: [{ lastDispatchAt: { $lte: cutoff } }, { lastDispatchAt: null }],
  })
    .select('_id')
    .limit(50);

  for (const { _id } of stale) {
    try {
      await dispatchRound(_id);
    } catch (err) {
      console.error('[dispatch] escalation failed for', String(_id), err.message);
    }
  }
  return stale.length;
}

export function startEscalationLoop() {
  const timer = setInterval(() => {
    escalateStale().catch((e) => console.error('[dispatch] loop error', e.message));
  }, config.dispatch.tickMs);
  timer.unref();
  return timer;
}
