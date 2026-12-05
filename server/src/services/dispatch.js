import { config } from '../config.js';
import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { OPEN_STATUSES } from '../models/constants.js';
import { haversineKm } from '../utils/geo.js';
import { notifyResponder } from './notify.js';

const { initialRadiusKm, maxRadiusKm, batchSize, escalateAfterMinutes, maxRounds } = config.dispatch;

export const radiusForRound = (round) => Math.min(initialRadiusKm * 2 ** round, maxRadiusKm);

/**
 * Nearest verified + available responders who handle this species, haven't
 * been notified yet, and whose own service radius covers the incident.
 */
export async function findCandidates(incident, radiusKm, alreadyNotified = []) {
  const query = {
    role: { $in: ['rescuer', 'vet'] },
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
