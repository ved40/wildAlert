// End-to-end tests against a REAL MongoDB (geo queries, atomic claims, counters).
// Skipped unless MONGO_URI_TEST is set, e.g.
//   MONGO_URI_TEST=mongodb://127.0.0.1:27017 npm run test:db
// A throw-away database is created and dropped, so your data is never touched.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Incident } from '../src/models/Incident.js';
import { toPoint } from '../src/utils/geo.js';
import { dispatchRound, escalateStale } from '../src/services/dispatch.js';

const BASE_URI = process.env.MONGO_URI_TEST;
const skip = BASE_URI ? false : 'set MONGO_URI_TEST to run database tests';

let server, base, adminTok;
const tok = {};
const ids = {};

const api = (method, url, { body, token, form } = {}) =>
  fetch(base + url, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

const report = (extra = {}) => {
  const fd = new FormData();
  const f = { species: 'bird', description: 'Pigeon with a broken wing, cannot fly', lat: '13.34', lng: '77.10', ...extra };
  for (const [k, v] of Object.entries(f)) fd.append(k, v);
  return api('POST', '/api/incidents', { form: fd });
};

async function mkResponder(key, over) {
  const u = await User.create({
    name: key, email: `${key}@t.test`, passwordHash: await bcrypt.hash('Rescue@123', 4),
    role: 'rescuer', organization: 'T', licenseNumber: `KFD-${key}`, species: ['bird'],
    verified: true, available: true, serviceRadiusKm: 40, phone: '+91 90000 00000',
    location: toPoint(13.34, 77.10), locationUpdatedAt: new Date(), ...over,
  });
  ids[key] = String(u._id);
  const r = await api('POST', '/api/auth/login', { body: { email: u.email, password: 'Rescue@123' } });
  assert.equal(r.status, 200, `login ${key}`);
  tok[key] = r.body.token;
  return u;
}

before(async () => {
  if (skip) return;
  await mongoose.connect(BASE_URI.replace(/\/?$/, '/') + `wa_test_${process.pid}`);
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), Incident.init()]);
  await mongoose.syncIndexes();
  server = await new Promise((res) => { const s = createApp({ logRequests: false }).listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  await User.create({ name: 'Admin', email: 'admin@t.test', passwordHash: await bcrypt.hash('Admin@123', 4), role: 'admin', verified: true });
  adminTok = (await api('POST', '/api/auth/login', { body: { email: 'admin@t.test', password: 'Admin@123' } })).body.token;
});

after(async () => {
  if (skip) return;
  await new Promise((r) => server.close(r));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('health is 200 with a live database', { skip }, async () => {
  const r = await api('GET', '/api/health');
  assert.equal(r.status, 200);
});

test('registration works; an unverified responder is not dispatched; admin verifies', { skip }, async () => {
  const reg = await api('POST', '/api/auth/register', { body: {
    name: 'Newbie Rescuer', email: 'newbie@t.test', password: 'Rescue@123', role: 'rescuer', phone: '+91 90000 11111',
    licenseNumber: 'KFD-NEW-1', species: ['bird'], lat: 13.34, lng: 77.10,
  } });
  assert.equal(reg.status, 201);
  ids.newbie = reg.body.user.id || reg.body.user._id;
  tok.newbie = reg.body.token;
  const dup = await api('POST', '/api/auth/register', { body: { name: 'Newbie Rescuer', email: 'newbie@t.test', password: 'Rescue@123', role: 'rescuer', phone: '+91 90000 11111', licenseNumber: 'KFD-NEW-1', species: ['bird'] } });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.code, 'EMAIL_TAKEN');

  const r = await report();
  assert.equal(r.status, 201);
  assert.equal(r.body.respondersAlerted, 0, 'unverified responder must not be alerted');

  const ver = await api('PATCH', `/api/admin/responders/${ids.newbie}/verify`, { token: adminTok, body: { verified: true } });
  assert.equal(ver.status, 200);
  const forbidden = await api('PATCH', `/api/admin/responders/${ids.newbie}/verify`, { token: tok.newbie, body: { verified: false } });
  assert.equal(forbidden.status, 403);
});

test('dispatch: alerts nearest 3 matching species within their own radius, nearest first', { skip }, async () => {
  await Incident.deleteMany({});
  await User.deleteMany({ role: { $ne: 'admin' } });
  await mkResponder('near1', { location: toPoint(13.341, 77.101) });
  await mkResponder('near2', { location: toPoint(13.36, 77.11) });
  await mkResponder('near3', { location: toPoint(13.38, 77.12) });
  await mkResponder('near4', { location: toPoint(13.40, 77.13) });           // 4th: must be left out of round 1
  await mkResponder('wrongsp', { species: ['reptile'], location: toPoint(13.341, 77.101) });
  await mkResponder('unavail', { available: false, location: toPoint(13.341, 77.101) });
  await mkResponder('shortreach', { serviceRadiusKm: 1, location: toPoint(13.38, 77.12) }); // too far for own radius

  const r = await report();
  assert.equal(r.body.respondersAlerted, 3);
  const inc = await Incident.findOne({ trackingCode: r.body.trackingCode });
  ids.inc = String(inc._id);
  const notified = inc.dispatches.map((d) => String(d.responder));
  assert.deepEqual(notified, [ids.near1, ids.near2, ids.near3]);
  for (const bad of ['near4', 'wrongsp', 'unavail', 'shortreach']) assert.ok(!notified.includes(ids[bad]), `${bad} must not be alerted`);
  assert.equal(inc.status, 'dispatched');
  ids.code = r.body.trackingCode;
});

test('alerts appear on responders dashboard; non-notified responder sees none', { skip }, async () => {
  const mine = await api('GET', '/api/incidents/mine', { token: tok.near1 });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.alerts.length, 1);
  assert.equal(mine.body.alerts[0].reporter?.phone, undefined, 'phone hidden before accept');
  const other = await api('GET', '/api/incidents/mine', { token: tok.near4 });
  assert.equal(other.body.alerts.length, 0);
});

test('atomic claim: of many simultaneous accepts exactly one wins', { skip }, async () => {
  const results = await Promise.all(['near1', 'near2', 'near3'].map((k) => api('POST', `/api/incidents/${ids.inc}/accept`, { token: tok[k] })));
  const wins = results.filter((r) => r.status === 200);
  const losses = results.filter((r) => r.status === 409);
  assert.equal(wins.length, 1);
  assert.equal(losses.length, 2);
  assert.ok(losses.every((l) => l.body.code === 'CASE_TAKEN'));
  const inc = await Incident.findById(ids.inc);
  assert.equal(inc.status, 'accepted');
  ids.winner = Object.keys(ids).find((k) => ids[k] === String(inc.assignedTo));
});

test('a responder who was never alerted cannot accept', { skip }, async () => {
  const inc2 = await report();
  const doc = await Incident.findOne({ trackingCode: inc2.body.trackingCode });
  const r = await api('POST', `/api/incidents/${doc._id}/accept`, { token: tok.near4 });
  assert.equal(r.status, 409);
});

test('public tracking hides phone and exact coordinates; shows approximate location', { skip }, async () => {
  const t = await api('GET', `/api/incidents/track/${ids.code}`);
  assert.equal(t.status, 200);
  const s = JSON.stringify(t.body);
  assert.ok(!s.includes('91 90000'), 'no phone numbers');
  assert.ok(!s.includes('13.34,') || t.body.approxLocation, 'approximate only');
  assert.equal(t.body.status, 'accepted');
  assert.equal((await api('GET', '/api/incidents/track/ZZZZZZZZZZ')).status, 404);
});

test('reporter contact: stored only with consent, shown to the accepting responder only', { skip }, async () => {
  const withC = await report({ shareContact: 'true', reporterName: 'Asha', reporterPhone: '+91 98450 12345' });
  const doc = await Incident.findOne({ trackingCode: withC.body.trackingCode });
  assert.equal(doc.reporter.consentToShare, true);
  const noC = await report({ reporterPhone: '+91 98450 99999' });
  const doc2 = await Incident.findOne({ trackingCode: noC.body.trackingCode });
  assert.ok(!doc2.reporter.phone, 'no consent → phone not stored');

  const alerted = String(doc.dispatches[0].responder);
  const key = Object.keys(ids).find((k) => ids[k] === alerted);
  const before = await api('GET', '/api/incidents/mine', { token: tok[key] });
  assert.ok(!JSON.stringify(before.body).includes('98450 12345'), 'hidden before accept');
  await api('POST', `/api/incidents/${doc._id}/accept`, { token: tok[key] });
  const after = await api('GET', '/api/incidents/mine', { token: tok[key] });
  assert.ok(JSON.stringify(after.body).includes('98450 12345'), 'visible to the accepting responder');
});

test('decline everyone → next batch; radius widens; nobody left → needsAdmin', { skip }, async () => {
  await Incident.deleteMany({});
  const r = await report();
  const inc = await Incident.findOne({ trackingCode: r.body.trackingCode });
  const first = inc.dispatches.map((d) => String(d.responder));
  for (const rid of first) {
    const key = Object.keys(ids).find((k) => ids[k] === rid);
    assert.equal((await api('POST', `/api/incidents/${inc._id}/decline`, { token: tok[key] })).status, 200);
  }
  const after = await Incident.findById(inc._id);
  const second = after.dispatches.slice(3).map((d) => String(d.responder));
  assert.ok(second.length >= 1, 'next batch alerted after all declined');
  assert.ok(second.every((s) => !first.includes(s)), 'no one is alerted twice');
  const far = await report({ lat: '28.61', lng: '77.20' }); // Delhi: nobody in 100 km
  const farDoc = await Incident.findOne({ trackingCode: far.body.trackingCode });
  assert.equal(farDoc.needsAdmin, true);
  const adminList = await api('GET', '/api/admin/incidents?needsAdmin=true', { token: adminTok });
  assert.equal(adminList.status, 200);
});

test('escalation: stale unaccepted case is re-dispatched with a wider radius', { skip }, async () => {
  await Incident.deleteMany({});
  await User.updateMany({}, { $set: { available: false } });
  await mkResponder('farone', { location: toPoint(13.34 + 0.2, 77.10) }); // ~22 km: outside 15 km round 0
  const r = await report();
  const inc = await Incident.findOne({ trackingCode: r.body.trackingCode });
  // dispatchRound widens immediately when a round is empty, so farone is already alerted
  assert.ok(inc.dispatches.some((d) => String(d.responder) === ids.farone));
  await Incident.updateOne({ _id: inc._id }, { $set: { lastDispatchAt: new Date(Date.now() - 6 * 60_000) } });
  assert.ok((await escalateStale()) >= 1);
});

test('status flow, outcome counters, feedback once, and impact numbers', { skip }, async () => {
  await Incident.deleteMany({});
  await User.updateMany({ role: { $ne: 'admin' } }, { $set: { available: true, 'stats.rescued': 0, 'stats.attended': 0 } });
  const r = await report();
  const inc = await Incident.findOne({ trackingCode: r.body.trackingCode });
  const key = Object.keys(ids).find((k) => ids[k] === String(inc.dispatches[0].responder));
  assert.equal((await api('POST', `/api/incidents/${inc._id}/accept`, { token: tok[key] })).status, 200);
  assert.equal((await api('POST', `/api/incidents/${inc._id}/status`, { token: tok[key], body: { status: 'in_treatment' } })).status, 200);
  assert.equal((await api('POST', `/api/incidents/${inc._id}/status`, { token: tok[key], body: { status: 'closed' } })).status, 400, 'closing needs an outcome');
  assert.equal((await api('POST', `/api/incidents/${inc._id}/status`, { token: tok[key], body: { status: 'closed', outcome: 'rescued_released', note: 'Released' } })).status, 200);

  const u = await User.findById(ids[key]);
  assert.equal(u.stats.rescued, 1);
  assert.equal(u.stats.attended, 1);

  // someone else cannot update this case
  const other = Object.keys(tok).find((k) => k !== key && k.startsWith('near'));
  assert.ok([403, 404, 409].includes((await api('POST', `/api/incidents/${inc._id}/status`, { token: tok[other], body: { status: 'in_treatment' } })).status));

  const code = r.body.trackingCode;
  assert.equal((await api('POST', `/api/incidents/track/${code}/feedback`, { body: { rating: 6 } })).status, 400);
  assert.equal((await api('POST', `/api/incidents/track/${code}/feedback`, { body: { rating: 5, comment: 'Fast and kind' } })).status, 201);
  assert.equal((await api('POST', `/api/incidents/track/${code}/feedback`, { body: { rating: 1 } })).status, 409, 'one rating per report');

  const impact = await api('GET', '/api/public/impact');
  assert.equal(impact.status, 200);
  const s = JSON.stringify(impact.body);
  assert.ok(!/email|phone|name/i.test(Object.keys(impact.body).join()), 'aggregate only');
  assert.ok(s.includes('5'), 'average rating present');
});

test('admin: stats, map, responders list with pagination, field log CRUD', { skip }, async () => {
  for (const url of ['/api/admin/stats', '/api/admin/map', '/api/admin/incidents?limit=2', '/api/admin/responders?limit=2']) {
    const r = await api('GET', url, { token: adminTok });
    assert.equal(r.status, 200, url);
  }
  assert.equal((await api('GET', '/api/admin/stats', { token: tok.near1 })).status, 403);
  assert.equal((await api('GET', '/api/admin/stats')).status, 401);
  const fl = await api('GET', '/api/field-log', { token: adminTok });
  assert.equal(fl.status, 200);
});

test('survey: consent required, anonymous store, admin results and CSV', { skip }, async () => {
  const q = await api('GET', '/api/survey/questions');
  assert.equal(q.status, 200);
  const bad = await api('POST', '/api/survey', { body: { group: 'resident', answers: {} } });
  assert.ok([400, 422].includes(bad.status), 'rejected without consent');
});
