import express from 'express';
import { createReview, getReviews } from '../controllers/reviewController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { CreateReviewSchema } from '../validators/reviewSchemas.js';
import { PaginationSchema } from '../validators/paginationSchema.js';

const router = express.Router();

router.get('/', validateQuery(PaginationSchema), getReviews);
router.post('/', authMiddleware, validateBody(CreateReviewSchema), createReview);

export default router;
