import express from 'express';
import { createReview, getReviews } from '../controllers/reviewController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import { CreateReviewSchema } from '../validators/reviewSchemas.js';

const router = express.Router();

router.get('/', getReviews);
router.post('/', authMiddleware, validateBody(CreateReviewSchema), createReview);

export default router;
