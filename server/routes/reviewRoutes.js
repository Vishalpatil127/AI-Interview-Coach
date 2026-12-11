import express from 'express';
import { createReview, getReviews } from '../controllers/reviewController.js';
import authMiddleware        from '../middleware/authMiddleware.js';
import { validateBody }      from '../middleware/validate.js';

const router = express.Router();

router.get('/', getReviews);

router.post('/',
  authMiddleware,
  validateBody({ rating: 'required|number', message: 'required|min:5' }),
  createReview
);

export default router;
