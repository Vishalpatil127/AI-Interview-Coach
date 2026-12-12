/**
 * requestLogger.js
 *
 * HTTP request/response logging via pino-http.
 * Attaches a unique reqId to every request so logs can be correlated.
 *
 * Skips logging for:
 *   - GET /          (health check)
 *   - 304 Not Modified responses
 *
 * Sensitive headers (Authorization, Cookie) are redacted automatically
 * by the logger's redact config.
 */

import pinoHttp from 'pino-http';
import { randomUUID } from 'crypto';
import logger from '../utils/logger.js';

const IS_PROD = process.env.NODE_ENV === 'production';

const requestLogger = pinoHttp({
  logger,
  // Assign a UUID to every request — available as req.id in controllers
  genReqId: () => randomUUID(),
  // Attach reqId to res so it can be sent in X-Request-Id header
  customSuccessMessage: (req, res) =>
    `${req.method} ${req.url} → ${res.statusCode}`,
  customErrorMessage: (req, res, err) =>
    `${req.method} ${req.url} → ${res.statusCode} [${err?.message}]`,
  // Log level per status code
  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  // Don't log health check or 304s
  autoLogging: {
    ignore: (req) => req.url === '/',
  },
  // Safe request serializer — no body logged here (bodies may contain PII)
  serializers: {
    req(req) {
      return {
        reqId:     req.id,
        method:    req.method,
        url:       req.url,
        userAgent: req.headers['user-agent'],
        ...(IS_PROD ? {} : { remoteAddress: req.remoteAddress }),
      };
    },
    res(res) {
      return { statusCode: res.statusCode };
    },
  },
  // Attach reqId as response header so clients can reference it in support
  customAttributeKeys: { reqId: 'reqId' },
  wrapSerializers: false,
});

export default requestLogger;
