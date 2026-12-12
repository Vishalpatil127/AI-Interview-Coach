/**
 * logger.js
 *
 * Centralized Pino logger.
 *
 * - Development : pretty-printed, coloured output via pino-pretty
 * - Production  : structured JSON (stdout → log aggregator)
 *
 * Sensitive field redaction (applied at logger level — cannot be bypassed):
 *   password, confirmPassword, token, resetPasswordToken,
 *   authorization (header), apiKey, GEMINI_API_KEY, GENAI_API_KEY,
 *   rawText (resume content), idToken
 */

import pino from 'pino';

const IS_PROD  = process.env.NODE_ENV === 'production';
const LOG_LEVEL = process.env.LOG_LEVEL || (IS_PROD ? 'info' : 'debug');

// Fields that must NEVER appear in logs
const REDACTED_PATHS = [
  'password',
  'confirmPassword',
  'token',
  'resetPasswordToken',
  'idToken',
  'req.headers.authorization',
  'req.headers.Authorization',
  'body.password',
  'body.confirmPassword',
  'body.token',
  'body.idToken',
  'body.rawText',           // resume content — can be large and PII-heavy
  'apiKey',
  'GEMINI_API_KEY',
  'GENAI_API_KEY',
];

const transport = !IS_PROD
  ? pino.transport({
      target:  'pino-pretty',
      options: {
        colorize:      true,
        translateTime: 'SYS:HH:MM:ss.l',
        ignore:        'pid,hostname',
      },
    })
  : undefined;

const logger = pino(
  {
    level: LOG_LEVEL,
    redact: {
      paths:  REDACTED_PATHS,
      censor: '[REDACTED]',
    },
    serializers: {
      err: (err) => ({
        type:    err.constructor?.name,
        message: err.message,
        status:  err.status,
        code:    err.code,
        ...(IS_PROD ? {} : { stack: err.stack }),
      }),
      req: (req) => ({
        reqId:  req.id,
        method: req.method,
        url:    req.url,
        ip: IS_PROD ? undefined : req.remoteAddress,
      }),
      res: (res) => ({
        statusCode: res.statusCode,
      }),
    },
    base: IS_PROD ? { env: process.env.NODE_ENV } : null,
  },
  transport || process.stdout
);

export default logger;

/**
 * Child loggers — create a child with a fixed module context.
 * Usage: const log = childLogger('authService');
 */
export function childLogger(module) {
  return logger.child({ module });
}
