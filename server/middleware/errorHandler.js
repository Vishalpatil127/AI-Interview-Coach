/**
 * errorHandler.js
 *
 * Centralized Express error-handling middleware.
 * Must be registered LAST in server.js (after all routes).
 *
 * Catches:
 *   - Errors passed via next(err)
 *   - Mongoose CastError / ValidationError
 *   - Duplicate key errors (code 11000)
 *   - JWT errors
 *   - Multer errors (re-exported from uploadValidation, but caught here as fallback)
 *
 * Never exposes stack traces or internal messages to clients in production.
 */

import mongoose from 'mongoose';

const IS_PROD = process.env.NODE_ENV === 'production';

export default function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  // Log the full error server-side
  console.error(`[errorHandler] ${req.method} ${req.path} →`, err.message || err);
  if (!IS_PROD) console.error(err.stack);

  // ── Mongoose CastError (invalid ObjectId) ────────────────────────────────
  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, error: `Invalid value for field: ${err.path}` });
  }

  // ── Mongoose ValidationError ─────────────────────────────────────────────
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ success: false, error: 'Validation failed', details });
  }

  // ── MongoDB duplicate key ────────────────────────────────────────────────
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({ success: false, error: `Duplicate value for ${field}` });
  }

  // ── JWT errors ───────────────────────────────────────────────────────────
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({ success: false, error: 'Invalid or expired token' });
  }

  // ── Intentional HTTP errors (thrown with a status property) ─────────────
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ success: false, error: err.message });
  }

  // ── Default 500 ──────────────────────────────────────────────────────────
  const message = IS_PROD ? 'An unexpected error occurred' : (err.message || 'Internal server error');
  return res.status(500).json({ success: false, error: message });
}
