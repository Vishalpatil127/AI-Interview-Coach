import express from 'express';
import rateLimit from 'express-rate-limit';
import authMiddleware from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import { CreateReportSchema } from '../validators/adminSchemas.js';
import { createReport } from '../controllers/adminController.js';

const router = express.Router();
const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many content reports. Try again later.' },
});

router.post('/', reportLimiter, authMiddleware, validateBody(CreateReportSchema), createReport);

export default router;
