/**
 * validate.js
 *
 * Zod-powered validation middleware factory.
 *
 * Usage:
 *   import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
 *   import { RegisterSchema } from '../validators/authSchemas.js';
 *
 *   router.post('/register', validateBody(RegisterSchema), register);
 *
 * On failure:  400 { success: false, error: 'Validation failed', details: [...] }
 * On success:  req.body / req.params / req.query is replaced with the
 *              Zod-parsed (stripped + coerced) value — unknown fields are removed.
 */

import { ZodError } from 'zod';

/** Format Zod issues into human-readable strings */
function formatErrors(zodError) {
  return zodError.issues.map((issue) => {
    const path = issue.path.length ? issue.path.join('.') : 'value';
    return `${path}: ${issue.message}`;
  });
}

/**
 * validateBody(schema)
 * Validates and strips req.body. Unknown fields are removed (Zod strip mode).
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        error:   'Validation failed',
        details: formatErrors(result.error),
      });
    }
    // Replace req.body with the parsed (stripped) value
    req.body = result.data;
    next();
  };
}

/**
 * validateParams(schema)
 * Validates URL path params.
 */
export function validateParams(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        error:   'Validation failed',
        details: formatErrors(result.error),
      });
    }
    req.params = result.data;
    next();
  };
}

/**
 * validateQuery(schema)
 * Validates query string params.
 */
export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        error:   'Validation failed',
        details: formatErrors(result.error),
      });
    }
    req.query = result.data;
    next();
  };
}
