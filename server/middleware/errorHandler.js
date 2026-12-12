/**
 * errorHandler.js
 *
 * Centralized Express error-handling middleware.
 * Must be registered LAST in server.js (after all routes).
 *
 * - Logs every error through Pino (structured JSON in prod, pretty in dev)
 * - Never exposes stack traces or internal details to clients in production
 * - Handles Mongoose, JWT, Zod, and intentional HTTP errors consistently
 */

import logger from '../utils/logger.js';

const IS_PROD = process.env.NODE_ENV === 'production';
const log     = logger.child({ module: 'errorHandler' });

export default function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const reqId  = req.id || '—';
  const route  = `${req.method} ${req.path}`;

  // ── Mongoose CastError (invalid ObjectId) ────────────────────────────────
  if (err.name === 'CastError') {
    log.warn({ reqId, route, err }, 'Invalid field value (CastError)');
    return res.status(400).json({ success: false, error: `Invalid value for field: ${err.path}` });
  }

  // ── Mongoose ValidationError ─────────────────────────────────────────────
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map((e) => e.message);
    log.warn({ reqId, route, details }, 'Mongoose validation failed');
    return res.status(400).json({ success: false, error: 'Validation failed', details });
  }

  // ── MongoDB duplicate key ────────────────────────────────────────────────
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    log.warn({ reqId, route, field }, 'Duplicate key error');
    return res.status(409).json({ success: false, error: `Duplicate value for ${field}` });
  }

  // ── JWT errors ───────────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    log.warn({ reqId, route, errName: err.name }, 'JWT error');
    return res.status(401).json({ success: false, error: 'Invalid or expired token' });
  }

  // ── Intentional HTTP errors (thrown with a .status property < 500) ───────
  if (err.status && err.status < 500) {
    log.warn({ reqId, route, status: err.status, msg: err.message }, 'Client error');
    return res.status(err.status).json({ success: false, error: err.message });
  }

  // ── Gemini API errors ─────────────────────────────────────────────────────
  if (err.constructor?.name === 'ApiError' || err.message?.includes('Gemini')) {
    log.error({ reqId, route, errType: 'GeminiApiError', msg: err.message }, 'Gemini API error');
    return res.status(502).json({ success: false, error: 'AI service temporarily unavailable. Please try again.' });
  }

  // ── Unhandled 500 ─────────────────────────────────────────────────────────
  log.error({ reqId, route, err }, 'Unhandled server error');

  const message = IS_PROD
    ? 'An unexpected error occurred'
    : (err.message || 'Internal server error');

  return res.status(500).json({ success: false, error: message });
}
