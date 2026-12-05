import mongoose from 'mongoose';
import { validationError } from './errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LICENSE_RE = /^[A-Za-z0-9][A-Za-z0-9\s/.\-]{2,79}$/;
const DAY_MS = 86_400_000;

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Collects every problem with a request instead of stopping at the first, so a
 * form can show all of them at once. Call `done()` to throw if any were found.
 *
 *   const v = new Validator();
 *   const name = v.str(body.name, 'name', { required: true, min: 2, max: 120 });
 *   v.done();
 *
 * Every method returns the cleaned value, or undefined when it was absent or invalid.
 */
export class Validator {
  constructor() {
    this.details = [];
  }

  fail(field, message) {
    this.details.push({ field, message });
    return undefined;
  }

  get ok() {
    return this.details.length === 0;
  }

  done() {
    if (!this.ok) throw validationError(this.details);
  }

  #absent(value) {
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  }

  str(value, field, { label = field, required = false, min = 0, max = 500, pattern, patternMessage } = {}) {
    if (this.#absent(value)) {
      if (required) this.fail(field, `${label} is required`);
      return undefined;
    }
    if (typeof value !== 'string') return this.fail(field, `${label} must be text`);
    // eslint-disable-next-line no-control-regex
    const s = value.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    if (s.length < min) return this.fail(field, `${label} must be at least ${min} characters`);
    if (s.length > max) return this.fail(field, `${label} must be at most ${max} characters`);
    if (pattern && !pattern.test(s)) return this.fail(field, patternMessage || `${label} is not valid`);
    return s;
  }

  name(value, field = 'name', { label = 'Name', required = true } = {}) {
    const s = this.str(value, field, { label, required, min: 2, max: 120 });
    if (s !== undefined && !/\p{L}/u.test(s)) return this.fail(field, `${label} must contain letters`);
    return s;
  }

  email(value, field = 'email', { required = true } = {}) {
    const s = this.str(value, field, { label: 'Email', required, max: 254 });
    if (s === undefined) return undefined;
    if (!EMAIL_RE.test(s)) return this.fail(field, 'Enter a valid email address');
    return s.toLowerCase();
  }

  phone(value, field = 'phone', { required = false, label = 'Phone number' } = {}) {
    const s = this.str(value, field, { label, required, max: 30 });
    if (s === undefined) return undefined;
    const digits = s.replace(/\D/g, '');
    if (!/^\+?[0-9(][0-9\s\-()]*$/.test(s) || digits.length < 7 || digits.length > 15) {
      return this.fail(field, `${label} must have 7 to 15 digits (spaces, dashes and a leading + are fine)`);
    }
    return s;
  }

  /** New-password rules. bcrypt only reads the first 72 bytes, so longer ones are refused. */
  newPassword(value, field = 'password') {
    if (typeof value !== 'string' || value === '') return this.fail(field, 'Password is required');
    if (value.length < 8) return this.fail(field, 'Password must be at least 8 characters');
    if (Buffer.byteLength(value) > 72) return this.fail(field, 'Password must be at most 72 bytes');
    if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
      return this.fail(field, 'Password must contain at least one letter and one number');
    }
    return value;
  }

  license(value, field = 'licenseNumber') {
    return this.str(value, field, {
      label: 'Licence number',
      required: true,
      pattern: LICENSE_RE,
      patternMessage: 'Licence number may contain letters, numbers, spaces, / . and - (3 to 80 characters)',
    });
  }

  enum(value, field, allowed, { required = false, label = field } = {}) {
    if (this.#absent(value)) {
      if (required) this.fail(field, `${label} is required`);
      return undefined;
    }
    if (typeof value !== 'string' || !allowed.includes(value)) {
      return this.fail(field, `${label} must be one of: ${allowed.join(', ')}`);
    }
    return value;
  }

  enumList(value, field, allowed, { required = false, min = 1, label = field } = {}) {
    if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) {
      if (required) this.fail(field, `Select at least ${min} option${min > 1 ? 's' : ''} for ${label}`);
      return undefined;
    }
    if (!Array.isArray(value) || value.some((x) => typeof x !== 'string' || !allowed.includes(x))) {
      return this.fail(field, `${label} contains an invalid choice`);
    }
    const list = [...new Set(value)];
    if (list.length < min) return this.fail(field, `Select at least ${min} option${min > 1 ? 's' : ''} for ${label}`);
    return list;
  }

  num(value, field, { required = false, min = -Infinity, max = Infinity, int = false, label = field } = {}) {
    if (this.#absent(value)) {
      if (required) this.fail(field, `${label} is required`);
      return undefined;
    }
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isFinite(n)) return this.fail(field, `${label} must be a number`);
    if (int && !Number.isInteger(n)) return this.fail(field, `${label} must be a whole number`);
    if (n < min || n > max) {
      const range = Number.isFinite(min) && Number.isFinite(max) ? `between ${min} and ${max}` : n < min ? `at least ${min}` : `at most ${max}`;
      return this.fail(field, `${label} must be ${range}`);
    }
    return n;
  }

  bool(value, field, { required = false, label = field } = {}) {
    if (this.#absent(value)) {
      if (required) this.fail(field, `${label} is required`);
      return undefined;
    }
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return this.fail(field, `${label} must be true or false`);
  }

  /** Latitude and longitude together. (0, 0) is rejected: it is what broken geolocation returns. */
  latlng(lat, lng, { required = true, latField = 'lat', lngField = 'lng' } = {}) {
    if (this.#absent(lat) && this.#absent(lng)) {
      if (required) this.fail(latField, 'A location is required. Share your location or drop a pin on the map.');
      return undefined;
    }
    const la = this.num(lat, latField, { required: true, min: -90, max: 90, label: 'Latitude' });
    const ln = this.num(lng, lngField, { required: true, min: -180, max: 180, label: 'Longitude' });
    if (la === undefined || ln === undefined) return undefined;
    if (la === 0 && ln === 0) {
      return this.fail(latField, 'That location looks wrong (0, 0). Please place the pin again.');
    }
    return { lat: la, lng: ln };
  }

  objectId(value, field = 'id') {
    if (typeof value !== 'string' || !mongoose.isValidObjectId(value) || String(value).length !== 24) {
      return this.fail(field, 'Invalid id');
    }
    return value;
  }

  date(value, field, { required = false, label = field, notFuture = false } = {}) {
    if (this.#absent(value)) {
      if (required) this.fail(field, `${label} is required`);
      return undefined;
    }
    const d = new Date(value);
    if (typeof value !== 'string' || Number.isNaN(d.getTime())) return this.fail(field, `${label} must be a valid date`);
    if (notFuture && d.getTime() > Date.now() + DAY_MS) return this.fail(field, `${label} cannot be in the future`);
    return d;
  }
}

/** Shortcut for route params: throws a 400 if the id is not a valid ObjectId. */
export function requireObjectId(value, field = 'id') {
  const v = new Validator();
  v.objectId(value, field);
  v.done();
  return value;
}
