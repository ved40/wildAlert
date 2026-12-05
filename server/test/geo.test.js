import test from 'node:test';
import assert from 'node:assert/strict';
import { approximate, haversineKm, isValidLatLng } from '../src/utils/geo.js';
import { radiusForRound } from '../src/services/dispatch.js';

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
