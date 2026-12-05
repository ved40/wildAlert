import test from 'node:test';
import assert from 'node:assert/strict';
import { Validator, escapeRegex, requireObjectId } from '../src/utils/validate.js';
import { AppError } from '../src/utils/errors.js';
import { pageMeta, parsePagination } from '../src/utils/pagination.js';
import { hasImageSignature } from '../src/middleware/upload.js';
import { rateLimit } from '../src/middleware/rateLimit.js';

const fields = (v) => v.details.map((d) => d.field);

test('collects every problem instead of stopping at the first', () => {
  const v = new Validator();
  v.name('', 'name');
  v.email('not-an-email', 'email');
  v.newPassword('short', 'password');
  assert.deepEqual(fields(v), ['name', 'email', 'password']);
  assert.throws(() => v.done(), (e) => e instanceof AppError && e.status === 400 && e.details.length === 3);
});

test('strings are trimmed, length-checked and stripped of control characters', () => {
  const v = new Validator();
  assert.equal(v.str('  hello\u0007 ', 'x', { max: 10 }), 'hello');
  assert.equal(v.str('abcdef', 'y', { max: 3 }), undefined);
  assert.equal(v.str({ $gt: '' }, 'z'), undefined); // objects are refused (NoSQL injection)
  assert.deepEqual(fields(v), ['y', 'z']);
});

test('emails are normalised and malformed ones refused', () => {
  const v = new Validator();
  assert.equal(v.email('  Asha@Example.COM '), 'asha@example.com');
  assert.equal(v.email('a@b'), undefined);
  assert.equal(v.email({ $ne: null }), undefined);
  assert.equal(v.details.length, 2);
});

test('passwords: length, letter + number, and the bcrypt 72-byte limit', () => {
  for (const [pw, ok] of [['Rescue@123', true], ['abcdefgh', false], ['12345678', false], ['short1', false], ['a1'.repeat(40), false]]) {
    const v = new Validator();
    assert.equal(v.newPassword(pw) !== undefined, ok, pw);
  }
});

test('phone numbers accept common formats and reject junk', () => {
  for (const [p, ok] of [['+91 98765 43210', true], ['(080) 2345-6789', true], ['98765', false], ['abcdefghij', false], ['9'.repeat(16), false]]) {
    const v = new Validator();
    assert.equal(v.phone(p, 'phone', { required: true }) !== undefined, ok, p);
  }
});

test('phone is optional unless required', () => {
  const v = new Validator();
  assert.equal(v.phone(undefined), undefined);
  assert.equal(v.ok, true);
  v.phone('', 'phone', { required: true });
  assert.equal(v.ok, false);
});

test('licence numbers', () => {
  for (const [l, ok] of [['KVC-10231', true], ['KFD/RS 5521', true], ['ab', false], ['<script>', false]]) {
    const v = new Validator();
    assert.equal(v.license(l) !== undefined, ok, l);
  }
});

test('enums and enum lists', () => {
  const v = new Validator();
  assert.equal(v.enum('bird', 's', ['bird', 'mammal']), 'bird');
  assert.equal(v.enum('dragon', 's', ['bird']), undefined);
  assert.deepEqual(v.enumList(['bird', 'bird', 'mammal'], 'l', ['bird', 'mammal']), ['bird', 'mammal']);
  assert.equal(v.enumList(['bird', 'x'], 'l2', ['bird']), undefined);
  v.enumList([], 'l3', ['bird'], { required: true });
  assert.deepEqual(fields(v), ['s', 'l2', 'l3']);
});

test('numbers: strings from forms are fine, ranges and integers are enforced', () => {
  const v = new Validator();
  assert.equal(v.num('25', 'n', { min: 1, max: 500 }), 25);
  assert.equal(v.num('0', 'a', { min: 1 }), undefined);
  assert.equal(v.num('1.5', 'b', { int: true }), undefined);
  assert.equal(v.num('abc', 'c'), undefined);
  assert.equal(v.num(Infinity, 'd'), undefined);
  assert.deepEqual(fields(v), ['a', 'b', 'c', 'd']);
});

test('booleans accept real and form-encoded values only', () => {
  const v = new Validator();
  assert.equal(v.bool('true', 'a'), true);
  assert.equal(v.bool(false, 'b'), false);
  assert.equal(v.bool('yes', 'c'), undefined);
  assert.deepEqual(fields(v), ['c']);
});

test('coordinates: range, pairing, and the (0, 0) broken-GPS value', () => {
  const ok = new Validator();
  assert.deepEqual(ok.latlng('13.34', '77.10'), { lat: 13.34, lng: 77.1 });
  for (const [lat, lng] of [[91, 0], [0, 181], [0, 0], ['x', 5], [10, undefined]]) {
    const v = new Validator();
    assert.equal(v.latlng(lat, lng), undefined, `${lat},${lng}`);
    assert.equal(v.ok, false);
  }
  const none = new Validator();
  none.latlng(undefined, undefined, { required: false });
  assert.equal(none.ok, true);
});

test('object ids', () => {
  assert.equal(requireObjectId('507f1f77bcf86cd799439011'), '507f1f77bcf86cd799439011');
  assert.throws(() => requireObjectId('nope'), (e) => e.status === 400);
  assert.throws(() => requireObjectId({ $gt: '' }), (e) => e.status === 400);
});

test('dates: valid, invalid, and not-in-the-future', () => {
  const v = new Validator();
  assert.ok(v.date('2026-11-10', 'd') instanceof Date);
  assert.equal(v.date('not a date', 'e'), undefined);
  assert.equal(v.date('2099-01-01', 'f', { notFuture: true }), undefined);
  assert.deepEqual(fields(v), ['e', 'f']);
});

test('regex search input is escaped', () => {
  assert.equal(escapeRegex('a.b*c(d)'), 'a\\.b\\*c\\(d\\)');
  assert.ok(new RegExp(escapeRegex('(((')).test('(((')); // would throw unescaped
});

test('pagination: defaults, limits and bad input', () => {
  assert.deepEqual(parsePagination({}), { page: 1, limit: 20, skip: 0 });
  assert.deepEqual(parsePagination({ page: '3', limit: '10' }), { page: 3, limit: 10, skip: 20 });
  for (const q of [{ page: '0' }, { page: 'x' }, { limit: '101' }, { limit: '-5' }, { page: '1.5' }]) {
    assert.throws(() => parsePagination(q), (e) => e.status === 400, JSON.stringify(q));
  }
  assert.deepEqual(parsePagination({ historyPage: '2' }, { pageKey: 'historyPage', limitKey: 'historyLimit', defaultLimit: 5 }), { page: 2, limit: 5, skip: 5 });
});

test('page metadata', () => {
  assert.deepEqual(pageMeta({ page: 1, limit: 20, total: 0 }), { page: 1, limit: 20, total: 0, pages: 1, hasPrev: false, hasNext: false });
  assert.deepEqual(pageMeta({ page: 2, limit: 20, total: 41 }), { page: 2, limit: 20, total: 41, pages: 3, hasPrev: true, hasNext: true });
  assert.equal(pageMeta({ page: 3, limit: 20, total: 41 }).hasNext, false);
});

test('image signatures: real images pass, renamed text files do not', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBP')]);
  assert.ok(hasImageSignature(jpeg) && hasImageSignature(png) && hasImageSignature(webp));
  assert.ok(!hasImageSignature(Buffer.from('<?php echo 1; ?> not an image')));
  assert.ok(!hasImageSignature(Buffer.from('short')));
});

test('rate limiter blocks after the limit with a 429 error and Retry-After', () => {
  const limit = rateLimit({ windowMs: 60_000, max: 2, message: 'slow down' });
  const headers = {};
  const res = { setHeader: (k, v) => (headers[k] = v) };
  const results = [];
  for (let i = 0; i < 3; i++) limit({ ip: '1.2.3.4' }, res, (err) => results.push(err));
  assert.equal(results[0], undefined);
  assert.equal(results[1], undefined);
  assert.equal(results[2].status, 429);
  assert.equal(results[2].code, 'RATE_LIMITED');
  assert.ok(Number(headers['Retry-After']) > 0);
  // a different client is unaffected
  limit({ ip: '9.9.9.9' }, res, (err) => results.push(err));
  assert.equal(results[3], undefined);
});
