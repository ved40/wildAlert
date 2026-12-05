/**
 * Errors the API throws on purpose. Anything that is NOT an AppError is treated
 * as unexpected: it is logged with the request id and the client only sees a
 * generic message.
 */
export class AppError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code   stable machine-readable code, e.g. VALIDATION_ERROR
   * @param {string} message safe, human-readable message
   * @param {{field?: string, message: string}[]} [details] per-field problems
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message = 'Bad request', details) =>
  new AppError(400, 'BAD_REQUEST', message, details);

export const validationError = (details) =>
  new AppError(400, 'VALIDATION_ERROR', details[0]?.message || 'Invalid input', details);

export const unauthorized = (message = 'Authentication required') =>
  new AppError(401, 'UNAUTHORIZED', message);

export const forbidden = (message = 'You do not have access to this resource') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (message = 'Not found') => new AppError(404, 'NOT_FOUND', message);

export const conflict = (message, code = 'CONFLICT') => new AppError(409, code, message);

export const tooManyRequests = (message = 'Too many requests, please slow down') =>
  new AppError(429, 'RATE_LIMITED', message);

/** Express 4 does not catch rejected promises; this forwards them to the error handler. */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
