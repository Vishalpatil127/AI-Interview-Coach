/**
 * apiResponse.js
 *
 * Consistent API response helpers.
 * Every controller uses these instead of calling res.json() directly,
 * ensuring a uniform envelope across all endpoints.
 *
 * Success envelope:  { success: true,  data: {...},    message?: string }
 * Error envelope:    { success: false, error: string,  details?: any    }
 */

/**
 * Send a successful response.
 * @param {object} res        — Express response object
 * @param {any}    data       — payload to send
 * @param {object} [opts]
 * @param {string} [opts.message]  — optional human-readable message
 * @param {number} [opts.status]   — HTTP status code (default 200)
 */
export function ok(res, data = null, { message, status = 200 } = {}) {
  const body = { success: true };
  if (data !== null && data !== undefined) body.data = data;
  if (message) body.message = message;
  return res.status(status).json(body);
}

/**
 * Send a 201 Created response.
 */
export function created(res, data = null, { message } = {}) {
  return ok(res, data, { message, status: 201 });
}

/**
 * Send an error response.
 * @param {object} res
 * @param {string} error    — human-readable error message
 * @param {object} [opts]
 * @param {number} [opts.status]   — HTTP status (default 400)
 * @param {any}    [opts.details]  — optional extra context (never raw stack traces)
 */
export function fail(res, error, { status = 400, details } = {}) {
  const body = { success: false, error };
  if (details !== undefined) body.details = details;
  return res.status(status).json(body);
}

/** 400 Bad Request */
export const badRequest = (res, error, details) => fail(res, error, { status: 400, details });

/** 401 Unauthorized */
export const unauthorized = (res, error = 'Unauthorized') => fail(res, error, { status: 401 });

/** 403 Forbidden */
export const forbidden = (res, error = 'Forbidden') => fail(res, error, { status: 403 });

/** 404 Not Found */
export const notFound = (res, error = 'Resource not found') => fail(res, error, { status: 404 });

/** 409 Conflict */
export const conflict = (res, error) => fail(res, error, { status: 409 });

/** 500 Internal Server Error — never expose internal messages to client */
export const serverError = (res, error = 'An unexpected error occurred') => fail(res, error, { status: 500 });
