import { z } from 'zod';

export const CreateReviewSchema = z.object({
  rating:  z.coerce.number().int().min(1, 'Rating must be at least 1').max(5, 'Rating must be at most 5'),
  message: z.string().trim().min(5, 'Review must be at least 5 characters').max(1000),
}).strict();
