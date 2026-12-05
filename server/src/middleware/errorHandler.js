import crypto from 'node:crypto';
import { AppError, notFound } from '../utils/errors.js';

/** Gives every request an id, echoed in the X-Request-Id header and in error bodies. */
export function requestId(req, res, next) {
  const incoming = String(req.headers['x-request-id'] || '').replace(/[^\w.-]/g, '').slice(0, 64);
  req.id = incoming || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

export function apiNotFound(req, _res, next) {
  next(notFound(`No such endpoint: ${req.method} ${req.originalUrl.split('?')[0]}`));
}

const NOT_FOUND_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Page not found · WildAlert</title>
<style>body{font-family:system-ui,sans-serif;background:#f6f3ea;color:#16302b;display:grid;place-items:center;min-height:100vh;margin:0}
main{max-width:30rem;padding:2rem;text-align:center}h1{font-size:4rem;margin:0}a{color:#276e49;font-weight:600}</style></head>
<body><main><h1>404</h1><p>We could not find that page or file.</p><p><a href="/">Back to WildAlert</a></p></main></body></html>`;

/** Last resort for anything that is not an /api request and matched nothing. */
export function fallbackNotFound(req, res) {
  res.status(404);
  if (req.accepts(['html', 'json']) === 'html') return res.type('html').send(NOT_FOUND_HTML);
  return res.json({ error: 'Not found', code: 'NOT_FOUND', requestId: req.id });
}

/**
 * Turns any thrown value into { status, code, message, details }.
 * Exported separately so it can be unit-tested without HTTP.
 */
export function normalizeError(err) {
  if (err instanceof AppError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }

  // body-parser
  if (err?.type === 'entity.parse.failed') {
    return { status: 400, code: 'INVALID_JSON', message: 'The request body is not valid JSON' };
  }
  if (err?.type === 'entity.too.large') {
    return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'The request is too large' };
  }

  // multer
  if (err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return { status: 413, code: 'FILE_TOO_LARGE', message: 'That photo is too large (maximum 5 MB)' };
    }
    return { status: 400, code: 'UPLOAD_ERROR', message: 'The upload could not be read. Send one image file only.' };
  }

  // jsonwebtoken
  if (err?.name === 'TokenExpiredError') {
    return { status: 401, code: 'TOKEN_EXPIRED', message: 'Your session has expired. Please sign in again.' };
  }
  if (err?.name === 'JsonWebTokenError' || err?.name === 'NotBeforeError') {
    return { status: 401, code: 'INVALID_TOKEN', message: 'Invalid session. Please sign in again.' };
  }

  // mongoose
  if (err?.name === 'ValidationError' && err.errors) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return { status: 400, code: 'VALIDATION_ERROR', message: details[0]?.message || 'Invalid input', details };
  }
  if (err?.name === 'CastError') {
    return err.path === '_id'
      ? { status: 400, code: 'INVALID_ID', message: 'Invalid id' }
      : { status: 400, code: 'VALIDATION_ERROR', message: `Invalid value for ${err.path}` };
  }
  if (err?.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0];
    return {
      status: 409,
      code: 'DUPLICATE',
      message: field === 'email' ? 'An account with this email already exists' : 'That record already exists',
      details: field ? [{ field, message: 'Already in use' }] : undefined,
    };
  }

  // database unreachable
  const msg = String(err?.message || '');
  if (
    err?.name === 'MongoServerSelectionError' ||
    err?.name === 'MongoNetworkError' ||
    err?.name === 'MongoNotConnectedError' ||
    /buffering timed out/i.test(msg)
  ) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'The service is temporarily unavailable. Please try again in a moment.',
    };
  }

  return { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.' };
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const { status, code, message, details } = normalizeError(err);

  if (status >= 500) {
    console.error(`[${req.id}] ${req.method} ${req.originalUrl} -> ${status} ${code}`, err);
  }
  if (err?.headers) for (const [k, v] of Object.entries(err.headers)) res.setHeader(k, v);

  res.status(status).json({ error: message, code, ...(details ? { details } : {}), requestId: req.id });
}
