/**
 * validate.js
 *
 * Lightweight request validation middleware factory.
 * Uses plain JS — no external schema library needed.
 *
 * Usage:
 *   import { validateBody, validateParams } from '../middleware/validate.js';
 *
 *   router.post('/register',
 *     validateBody({ email: 'required|email', password: 'required|min:8' }),
 *     register
 *   );
 *
 * Supported rules (pipe-separated):
 *   required          — field must be present and non-empty
 *   email             — must match basic email pattern
 *   min:<n>           — string length >= n
 *   max:<n>           — string length <= n
 *   number            — must be a number
 *   array             — must be an array
 *   in:<a>,<b>,...    — value must be one of the listed options
 */

const EMAIL_RE = /\S+@\S+\.\S+/;

function applyRules(value, rules, field) {
  const errors = [];
  const ruleList = rules.split('|').map((r) => r.trim());

  for (const rule of ruleList) {
    if (rule === 'required') {
      if (value === undefined || value === null || value === '') {
        errors.push(`${field} is required`);
      }
    } else if (rule === 'email') {
      if (value && !EMAIL_RE.test(value)) {
        errors.push(`${field} must be a valid email address`);
      }
    } else if (rule === 'number') {
      if (value !== undefined && value !== null && value !== '' && isNaN(Number(value))) {
        errors.push(`${field} must be a number`);
      }
    } else if (rule === 'array') {
      if (value !== undefined && !Array.isArray(value)) {
        errors.push(`${field} must be an array`);
      }
    } else if (rule.startsWith('min:')) {
      const min = Number(rule.split(':')[1]);
      if (value && String(value).length < min) {
        errors.push(`${field} must be at least ${min} characters`);
      }
    } else if (rule.startsWith('max:')) {
      const max = Number(rule.split(':')[1]);
      if (value && String(value).length > max) {
        errors.push(`${field} must be at most ${max} characters`);
      }
    } else if (rule.startsWith('in:')) {
      const allowed = rule.split(':')[1].split(',');
      if (value !== undefined && !allowed.includes(String(value))) {
        errors.push(`${field} must be one of: ${allowed.join(', ')}`);
      }
    }
  }
  return errors;
}

/**
 * validateBody(schema)
 * schema: { fieldName: 'rule1|rule2', ... }
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const errors = [];
    for (const [field, rules] of Object.entries(schema)) {
      const value = req.body?.[field];
      errors.push(...applyRules(value, rules, field));
    }
    if (errors.length) {
      return res.status(400).json({ success: false, error: 'Validation failed', details: errors });
    }
    next();
  };
}

/**
 * validateParams(schema)
 * Validates URL params (req.params)
 */
export function validateParams(schema) {
  return (req, res, next) => {
    const errors = [];
    for (const [field, rules] of Object.entries(schema)) {
      const value = req.params?.[field];
      errors.push(...applyRules(value, rules, field));
    }
    if (errors.length) {
      return res.status(400).json({ success: false, error: 'Validation failed', details: errors });
    }
    next();
  };
}
