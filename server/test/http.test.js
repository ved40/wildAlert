// End-to-end HTTP tests for everything that is decided BEFORE the database is
// touched: routing, 404s, parsing, validation, auth gates and uploads.
// No MongoDB is needed (and none is connected).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';

let server;
let base;
let tmpDist;

before(async () => {
  tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-dist-'));
  fs.writeFileSync(path.join(tmpDist, 'index.html'), '<!doctype html><title>spa</title><div id="root"></div>');
  const app = createApp({ clientDist: tmpDist, logRequests: false });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDist, { recursive: true, force: true });
});

const json = (res) => res.json();
const post = (url, body, headers = {}) =>
  fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

const validReport = (extra = {}) => {
  const fd = new FormData();
  const fields = { species: 'bird', description: 'Pigeon with a broken wing', lat: '13.34', lng: '77.10', ...extra };
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) fd.append(k, v);
  return fd;
};

test('unknown API route: JSON 404 with a code and request id', async () => {
  const res = await fetch(`${base}/api/does-not-exist`);
  assert.equal(res.status, 404);
  const body = await json(res);
  assert.equal(body.code, 'NOT_FOUND');
  assert.match(body.error, /GET \/api\/does-not-exist/);
  assert.ok(body.requestId);
  assert.equal(res.headers.get('x-request-id'), body.requestId);
});

test('an incoming X-Request-Id is echoed back', async () => {
  const res = await fetch(`${base}/api/nope`, { headers: { 'x-request-id': 'abc-123' } });
  assert.equal(res.headers.get('x-request-id'), 'abc-123');
});

test('client routes get the single-page app, missing files get a real 404', async () => {
  const spa = await fetch(`${base}/some/client/route`, { headers: { accept: 'text/html' } });
  assert.equal(spa.status, 200);
  assert.match(await spa.text(), /id="root"/);

  const missing = await fetch(`${base}/uploads/missing.jpg`, { headers: { accept: 'text/html' } });
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /404/);

  const asset = await fetch(`${base}/assets/nope.js`, { headers: { accept: '*/*' } });
  assert.equal(asset.status, 404);
});

test('non-API 404 for a JSON client is JSON', async () => {
  const res = await fetch(`${base}/uploads/missing.jpg`, { headers: { accept: 'application/json' } });
  assert.equal(res.status, 404);
  assert.equal((await json(res)).code, 'NOT_FOUND');
});

test('health reports the database as unavailable with a 503', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 503);
  assert.equal((await json(res)).db, 'unavailable');
});

test('malformed JSON body is a 400 INVALID_JSON, not a 500', async () => {
  const res = await post('/api/auth/login', '{"email": ');
  assert.equal(res.status, 400);
  assert.equal((await json(res)).code, 'INVALID_JSON');
});

test('oversized JSON body is a 413', async () => {
  const res = await post('/api/auth/login', { email: 'a@b.co', password: 'x'.repeat(200_000) });
  assert.equal(res.status, 413);
});

test('login rejects NoSQL-injection style input before touching the database', async () => {
  const res = await post('/api/auth/login', { email: { $gt: '' }, password: 'whatever1' });
  assert.equal(res.status, 400);
  const body = await json(res);
  assert.equal(body.code, 'VALIDATION_ERROR');
  assert.ok(body.details.some((d) => d.field === 'email'));
});

test('registration reports every invalid field at once', async () => {
  const res = await post('/api/auth/register', { name: '', email: 'bad', password: 'short', role: 'admin', licenseNumber: '', species: [] });
  assert.equal(res.status, 400);
  const body = await json(res);
  const fields = body.details.map((d) => d.field);
  for (const f of ['name', 'email', 'password', 'role', 'phone', 'licenseNumber', 'species']) {
    assert.ok(fields.includes(f), `expected an error for ${f}, got ${fields}`);
  }
});

test('registration cannot create an admin', async () => {
  const res = await post('/api/auth/register', { name: 'Eve', email: 'eve@example.com', password: 'Passw0rd!x', role: 'admin', phone: '9876543210', licenseNumber: 'KVC-1', species: ['bird'] });
  assert.equal(res.status, 400);
  assert.ok((await json(res)).details.some((d) => d.field === 'role'));
});

test('reporter registration does not require license, phone or species', async () => {
  const res = await post('/api/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'Passw0rd!x', role: 'reporter' });
  assert.notEqual(res.status, 400);
});

test('protected routes: no token is 401, a bad token is 401 INVALID_TOKEN', async () => {
  for (const url of ['/api/admin/stats', '/api/incidents/mine', '/api/field-log', '/api/survey/responses', '/api/auth/me']) {
    const res = await fetch(base + url);
    assert.equal(res.status, 401, url);
    assert.equal((await json(res)).code, 'UNAUTHORIZED');
  }
  for (const [method, url] of [
    ['GET', '/api/auth/impact'],
    ['GET', '/api/incidents/my-certificate'],
    ['GET', '/api/admin/helplines'],
    ['PUT', '/api/admin/helplines'],
    ['POST', '/api/auth/me/fcm-token'],
    ['DELETE', '/api/auth/me/fcm-token'],
    ['POST', '/api/auth/me/test-push'],
    ['POST', '/api/incidents/6b152862795d879b49176056/handover'],
  ]) {
    const res = await fetch(base + url, {
      method,
      headers: method === 'GET' ? {} : { 'content-type': 'application/json' },
      body: method === 'GET' ? undefined : '{}',
    });
    assert.equal(res.status, 401, `${method} ${url}`);
    assert.equal((await json(res)).code, 'UNAUTHORIZED');
  }
  const bad = await fetch(`${base}/api/admin/stats`, { headers: { authorization: 'Bearer not.a.jwt' } });
  assert.equal(bad.status, 401);
  assert.equal((await json(bad)).code, 'INVALID_TOKEN');
});

test('public helplines endpoint serves only verified config entries', async () => {
  const res = await fetch(`${base}/api/public/helplines?lat=13.34&lng=77.10`);
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.ok(Array.isArray(body.helplines));
  assert.ok(body.helplines.some((h) => h.number === '112'));
  assert.ok(!body.helplines.some((h) => h.number === '1926'), 'unverified helplines must stay hidden until verified');
});

test('public push-config returns unconfigured cleanly when Firebase is not set', async () => {
  const origSa = config.notify.fcm.serviceAccount;
  config.notify.fcm.serviceAccount = null;
  try {
    const res = await fetch(`${base}/api/public/push-config`);
    assert.equal(res.status, 200);
    const body = await json(res);
    assert.equal(body.configured, false);
    assert.equal(body.firebaseConfig, null);
    assert.equal(body.vapidKey, null);
  } finally {
    config.notify.fcm.serviceAccount = origSa;
  }
});

test('report: missing location and animal type are both reported', async () => {
  const res = await fetch(`${base}/api/incidents`, { method: 'POST', body: validReport({ lat: undefined, lng: undefined, species: undefined }) });
  assert.equal(res.status, 400);
  const fields = (await json(res)).details.map((d) => d.field);
  assert.ok(fields.includes('lat'));
  assert.ok(fields.includes('species'));
});

test('report: (0, 0) location, out-of-range and junk coordinates are refused', async () => {
  for (const [lat, lng] of [['0', '0'], ['95', '10'], ['abc', '10']]) {
    const res = await fetch(`${base}/api/incidents`, { method: 'POST', body: validReport({ lat, lng }) });
    assert.equal(res.status, 400, `${lat},${lng}`);
  }
});

test('report: needs a description or a photo, and consent-gated contact needs a valid phone', async () => {
  let res = await fetch(`${base}/api/incidents`, { method: 'POST', body: validReport({ description: '' }) });
  assert.equal(res.status, 400);
  assert.ok((await json(res)).details.some((d) => d.field === 'description'));

  res = await fetch(`${base}/api/incidents`, { method: 'POST', body: validReport({ shareContact: 'true', reporterPhone: '12' }) });
  assert.equal(res.status, 400);
  assert.ok((await json(res)).details.some((d) => d.field === 'reporterPhone'));
});

test('report: wrong file type, oversized photo and a text file pretending to be a JPEG', async () => {
  let fd = validReport();
  fd.append('photo', new Blob(['hello'], { type: 'text/plain' }), 'a.txt');
  let res = await fetch(`${base}/api/incidents`, { method: 'POST', body: fd });
  assert.equal(res.status, 400);
  assert.equal((await json(res)).code, 'INVALID_FILE_TYPE');

  fd = validReport();
  fd.append('photo', new Blob([Buffer.alloc(6 * 1024 * 1024, 1)], { type: 'image/jpeg' }), 'big.jpg');
  res = await fetch(`${base}/api/incidents`, { method: 'POST', body: fd });
  assert.equal(res.status, 413);
  assert.equal((await json(res)).code, 'FILE_TOO_LARGE');

  const before = new Set(fs.readdirSync(config.uploadDir));
  fd = validReport();
  fd.append('photo', new Blob(['<?php system($_GET[0]); ?> definitely not a jpeg'], { type: 'image/jpeg' }), 'evil.jpg');
  res = await fetch(`${base}/api/incidents`, { method: 'POST', body: fd });
  assert.equal(res.status, 400);
  assert.equal((await json(res)).code, 'INVALID_FILE_TYPE');
  await new Promise((r) => setTimeout(r, 100));
  const added = fs.readdirSync(config.uploadDir).filter((f) => !before.has(f));
  assert.deepEqual(added, [], 'a rejected upload must not stay on disk');
});

test('tracking: malformed codes are a 404 without a database lookup', async () => {
  for (const code of ['x', 'ZZZZZZZZZZ', '123', 'A'.repeat(40)]) {
    const res = await fetch(`${base}/api/incidents/track/${code}`);
    assert.equal(res.status, 404, code);
  }
});

test('feedback: rating must be a whole number from 1 to 5', async () => {
  for (const rating of [0, 6, 2.5, 'great', undefined]) {
    const res = await post('/api/incidents/track/ABCDEF0123/feedback', { rating });
    assert.equal(res.status, 400, String(rating));
    assert.equal((await json(res)).code, 'VALIDATION_ERROR');
  }
});

test('survey: consent, group and answers are validated', async () => {
  let res = await post('/api/survey', { group: 'public', answers: {} });
  assert.equal(res.status, 400);
  assert.ok((await json(res)).details.some((d) => d.field === 'consent'));

  res = await post('/api/survey', { consent: true, group: 'alien', answers: {} });
  assert.equal(res.status, 400);

  res = await post('/api/survey', { consent: true, group: 'public', answers: { p_encountered: 'yes' } });
  assert.equal(res.status, 400); // required questions missing

  res = await post('/api/survey', { consent: true, group: 'public', surveyDate: '2099-01-01', answers: {} });
  assert.equal(res.status, 400);
});

test('the survey question list is public', async () => {
  const res = await fetch(`${base}/api/survey/questions`);
  assert.equal(res.status, 200);
  const body = await json(res);
  assert.equal(body.groups.length, 3);
  assert.ok(body.questions.length >= 15);
});

test('analyze-photo: requires a real image and cleans up temporary uploads', async () => {
  const origG = config.triage.geminiApiKey;
  const origA = config.triage.apiKey;
  config.triage.geminiApiKey = '';
  config.triage.apiKey = '';
  try {
    let res = await fetch(`${base}/api/incidents/analyze-photo`, { method: 'POST', body: new FormData() });
    assert.equal(res.status, 400);
    assert.equal((await json(res)).code, 'VALIDATION_ERROR');

    const before = new Set(fs.readdirSync(config.uploadDir));
    const tinyPng = Buffer.from(
      '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fea7d655950000000049454e44ae426082',
      'hex'
    );
    const fd = new FormData();
    fd.append('photo', new Blob([tinyPng], { type: 'image/png' }), 'bird.png');
    res = await fetch(`${base}/api/incidents/analyze-photo`, { method: 'POST', body: fd });
    assert.equal(res.status, 200);
    const body = await json(res);
    assert.equal(body.available, false);

    await new Promise((r) => setTimeout(r, 100));
    const added = fs.readdirSync(config.uploadDir).filter((f) => !before.has(f));
    assert.deepEqual(added, [], 'analyze-photo must discard temporary files after analysis');
  } finally {
    config.triage.geminiApiKey = origG;
    config.triage.apiKey = origA;
  }
});
