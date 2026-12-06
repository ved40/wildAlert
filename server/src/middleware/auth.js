import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpires,
  });
}

export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) return next(unauthorized());

    // jwt errors (expired / malformed) become 401 in the central handler.
    const payload = jwt.verify(token, config.jwtSecret);

    // A database failure here must NOT look like a bad login: it propagates as 503/500.
    const user = await User.findById(payload.sub);
    if (!user) return next(unauthorized('This account no longer exists'));

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) return next();

    const payload = jwt.verify(token, config.jwtSecret);
    req.user = (await User.findById(payload.sub)) || null;
  } catch {
    req.user = null;
  }
  next();
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
