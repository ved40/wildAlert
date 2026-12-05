import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { normalizeError } from '../src/middleware/errorHandler.js';
import { AppError, conflict, notFound, validationError } from '../src/utils/errors.js';
import { User } from '../src/models/User.js';

test('AppError passes through unchanged', () => {
  assert.deepEqual(normalizeError(notFound('nope')), { status: 404, code: 'NOT_FOUND', message: 'nope', details: undefined });
  assert.equal(normalizeError(conflict('taken', 'CASE_TAKEN')).code, 'CASE_TAKEN');
  const e = normalizeError(validationError([{ field: 'a', message: 'A is bad' }]));
  assert.equal(e.message, 'A is bad');
  assert.equal(e.details.length, 1);
});

test('malformed JSON and oversized bodies', () => {
  assert.equal(normalizeError(Object.assign(new Error('x'), { type: 'entity.parse.failed' })).code, 'INVALID_JSON');
  assert.equal(normalizeError(Object.assign(new Error('x'), { type: 'entity.too.large' })).status, 413);
});

test('upload errors', () => {
  const big = new (class MulterError extends Error { name = 'MulterError'; code = 'LIMIT_FILE_SIZE'; })();
  assert.equal(normalizeError(big).status, 413);
  const other = new (class MulterError extends Error { name = 'MulterError'; code = 'LIMIT_UNEXPECTED_FILE'; })();
  assert.equal(normalizeError(other).status, 400);
});

test('JWT errors are 401s with distinct codes', () => {
  assert.equal(normalizeError(Object.assign(new Error('x'), { name: 'TokenExpiredError' })).code, 'TOKEN_EXPIRED');
  assert.equal(normalizeError(Object.assign(new Error('x'), { name: 'JsonWebTokenError' })).status, 401);
});

test('Mongoose validation errors become per-field details', () => {
  const err = new User({}).validateSync();
  const out = normalizeError(err);
  assert.equal(out.status, 400);
  assert.equal(out.code, 'VALIDATION_ERROR');
  assert.ok(out.details.some((d) => d.field === 'email'));
});

test('Mongoose cast errors: a bad _id is INVALID_ID', () => {
  const err = new mongoose.Error.CastError('ObjectId', 'abc', '_id');
  assert.equal(normalizeError(err).code, 'INVALID_ID');
  assert.equal(normalizeError(new mongoose.Error.CastError('Number', 'x', 'rating')).code, 'VALIDATION_ERROR');
});

test('duplicate key on email is a friendly 409', () => {
  const out = normalizeError({ code: 11000, keyValue: { email: 'a@b.co' } });
  assert.equal(out.status, 409);
  assert.match(out.message, /email already exists/);
});

test('database outage is 503, not a scary 500 or a fake 401', () => {
  assert.equal(normalizeError(Object.assign(new Error('x'), { name: 'MongoServerSelectionError' })).status, 503);
  assert.equal(normalizeError(new Error('Operation `users.findOne()` buffering timed out after 10000ms')).status, 503);
});

test('unknown errors become a generic 500 that leaks nothing', () => {
  const out = normalizeError(new Error('password=hunter2 stack trace secret'));
  assert.equal(out.status, 500);
  assert.equal(out.code, 'INTERNAL_ERROR');
  assert.ok(!out.message.includes('hunter2'));
  assert.ok(new AppError(418, 'TEAPOT', 'short and stout') instanceof Error);
});
