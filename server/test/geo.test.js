import test from 'node:test';
import assert from 'node:assert/strict';
import { approximate, haversineKm, isValidLatLng } from '../src/utils/geo.js';
import { isRecentlyActive, isWithinSchedule, radiusForRound } from '../src/services/dispatch.js';

test('haversine: Bengaluru to Tumakuru is roughly 60-70 km', () => {
  const d = haversineKm([77.5946, 12.9716], [77.101, 13.3409]);
  assert.ok(d > 55 && d < 75, `got ${d}`);
});

test('haversine: identical points are 0 km apart', () => {
  assert.equal(haversineKm([77, 13], [77, 13]), 0);
});

test('coordinate validation', () => {
  assert.ok(isValidLatLng(13.3, 77.1));
  assert.ok(!isValidLatLng(91, 0));
  assert.ok(!isValidLatLng(NaN, 0));
});

test('public location is rounded to ~1 km', () => {
  assert.deepEqual(approximate([77.10123, 13.34098]), [77.1, 13.34]);
});

test('dispatch radius doubles each round and is capped', () => {
  assert.equal(radiusForRound(0), 15);
  assert.equal(radiusForRound(1), 30);
  assert.equal(radiusForRound(10), 100);
});

test('isWithinSchedule respects IST windows, midnight crossing, and critical emergency override', () => {
  assert.equal(isWithinSchedule({ schedule: { enabled: false, startHour: 9, endHour: 17 } }, new Date('2026-01-01T20:00:00Z')), true);

  // IST (+05:30): 09:30Z is 15:00 IST (inside 07:00-21:00), 20:30Z is 02:00 IST (outside 07:00-21:00)
  const dayUser = { schedule: { enabled: true, startHour: 7, endHour: 21, allowCriticalOverride: true } };
  assert.equal(isWithinSchedule(dayUser, new Date('2026-01-01T09:30:00Z'), 'moderate'), true);
  assert.equal(isWithinSchedule(dayUser, new Date('2026-01-01T20:30:00Z'), 'moderate'), false);
  // Critical override alerts during quiet hours unless opted out
  assert.equal(isWithinSchedule(dayUser, new Date('2026-01-01T20:30:00Z'), 'critical'), true);
  assert.equal(
    isWithinSchedule({ schedule: { enabled: true, startHour: 7, endHour: 21, allowCriticalOverride: false } }, new Date('2026-01-01T20:30:00Z'), 'critical'),
    false
  );

  // Midnight-crossing shift 22:00-06:00 IST
  const nightUser = { schedule: { enabled: true, startHour: 22, endHour: 6, allowCriticalOverride: false } };
  assert.equal(isWithinSchedule(nightUser, new Date('2026-01-01T20:30:00Z'), 'moderate'), true);  // 02:00 IST
  assert.equal(isWithinSchedule(nightUser, new Date('2026-01-01T17:00:00Z'), 'moderate'), true);  // 22:30 IST
  assert.equal(isWithinSchedule(nightUser, new Date('2026-01-01T09:30:00Z'), 'moderate'), false); // 15:00 IST
});

test('isRecentlyActive skips responders past the 72-hour cutoff', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  assert.equal(isRecentlyActive({ lastActiveAt: new Date('2026-01-09T12:00:00Z') }, now, 72), true);
  assert.equal(isRecentlyActive({ lastActiveAt: new Date('2026-01-06T00:00:00Z') }, now, 72), false);
});
