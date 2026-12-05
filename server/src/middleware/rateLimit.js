import { tooManyRequests } from '../utils/errors.js';

// Tiny in-memory fixed-window limiter. Good enough for a single-process
// deployment; swap for a shared store (e.g. Redis) if you scale out.
export function rateLimit({ windowMs, max, message = 'Too many requests, please slow down' }) {
  const hits = new Map();

  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return next(tooManyRequests(message));
    }
    next();
  };
}
