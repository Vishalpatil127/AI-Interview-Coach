import express      from 'express';
import cors         from 'cors';
import dotenv       from 'dotenv';
import mongoose     from 'mongoose';
import compression  from 'compression';
import helmet       from 'helmet';
import rateLimit    from 'express-rate-limit';

import logger        from './utils/logger.js';
import requestLogger from './middleware/requestLogger.js';
import errorHandler  from './middleware/errorHandler.js';

import authRoutes      from './routes/authRoutes.js';
import resumeRoutes    from './routes/resumeRoutes.js';
import interviewRoutes from './routes/interviewRoutes.js';
import reviewRoutes    from './routes/reviewRoutes.js';
import learningRoadmapRoutes from './routes/learningRoadmapRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import reportRoutes from './routes/reportRoutes.js';

dotenv.config();

const log      = logger.child({ module: 'server' });
const app      = express();
const PORT     = process.env.PORT     || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/fullstack';
const IS_PROD  = process.env.NODE_ENV === 'production';

/* ── Security & compression ─────────────────────────────────────────────── */
app.use(helmet({ contentSecurityPolicy: false }));
app.use(compression());

/* ── HTTP request logging (must be before routes) ───────────────────────── */
app.use(requestLogger);

/* ── Attach reqId as response header so clients can cite it in support ───── */
app.use((req, res, next) => {
  if (req.id) res.setHeader('X-Request-Id', req.id);
  next();
});

/* ── Rate limiting ───────────────────────────────────────────────────────── */
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max:      200,
  standardHeaders: true,
  legacyHeaders:   false,
  message: { success: false, error: 'Too many requests, please try again later.' },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max:      20,
  standardHeaders: true,
  legacyHeaders:   false,
  message: { success: false, error: 'Too many auth attempts, please try again later.' },
});
const resetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max:      5,
  standardHeaders: true,
  legacyHeaders:   false,
  message: { success: false, error: 'Too many password reset attempts. Wait an hour and try again.' },
});
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many administrative requests. Try again later.' },
});

app.use(globalLimiter);

/* ── Body parsing ────────────────────────────────────────────────────────── */
app.use(cors());
app.use(express.json({ limit: '2mb' }));

/* ── Routes ──────────────────────────────────────────────────────────────── */
app.use('/api/auth/forgot-password', resetLimiter);
app.use('/api/auth/reset-password',  resetLimiter);
app.use('/api/auth',           authLimiter,  authRoutes);
app.use('/api/resume',         resumeRoutes);
app.use('/api/interviews',     interviewRoutes);
app.use('/api/reviews',        reviewRoutes);
app.use('/api/learning-roadmap', learningRoadmapRoutes);
app.use('/api/admin', adminLimiter, adminRoutes);
app.use('/api/reports', reportRoutes);

app.get('/', (_req, res) => {
  res.json({ status: 'ok', message: 'AI Interview Coach API is running' });
});

/* ── 404 for unmatched routes ────────────────────────────────────────────── */
app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

/* ── Centralized error handler (must be last) ────────────────────────────── */
app.use(errorHandler);

/* ── MongoDB + server startup ────────────────────────────────────────────── */
async function startServer() {
  try {
    await mongoose.connect(MONGO_URI);
    log.info({ uri: IS_PROD ? '[hidden]' : MONGO_URI }, 'Connected to MongoDB');
  } catch (err) {
    log.fatal({ err }, 'Failed to connect to MongoDB — exiting');
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    log.info({ port: PORT, env: process.env.NODE_ENV || 'development' }, 'Server listening');
  });

  /* ── Graceful shutdown ───────────────────────────────────────────────── */
  async function shutdown(signal) {
    log.warn({ signal }, 'Shutdown signal received — closing gracefully');

    server.close(async () => {
      log.info('HTTP server closed');
      try {
        await mongoose.connection.close();
        log.info('MongoDB connection closed');
      } catch (err) {
        log.error({ err }, 'Error closing MongoDB connection');
      }
      process.exit(0);
    });

    // Force-kill if still open after 10 s
    setTimeout(() => {
      log.error('Graceful shutdown timed out — forcing exit');
      process.exit(1);
    }, 10_000);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  /* ── Uncaught exception / unhandled rejection safety net ─────────────── */
  process.on('uncaughtException', (err) => {
    log.fatal({ err }, 'Uncaught exception — shutting down');
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    log.fatal({ reason: String(reason) }, 'Unhandled promise rejection — shutting down');
    process.exit(1);
  });
}

startServer();
