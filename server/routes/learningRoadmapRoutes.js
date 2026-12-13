import express from 'express';
import { z } from 'zod';
import authMiddleware from '../middleware/authMiddleware.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import {
  getRoadmap,
  regenerateRoadmap,
  updateTaskCompletion,
} from '../controllers/learningRoadmapController.js';

const router = express.Router();

const TaskParamsSchema = z.object({
  taskId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid task ID'),
});
const TaskCompletionSchema = z.object({
  completed: z.boolean(),
});

router.get('/', authMiddleware, getRoadmap);
router.post('/regenerate', authMiddleware, regenerateRoadmap);
router.patch('/tasks/:taskId', authMiddleware, validateParams(TaskParamsSchema), validateBody(TaskCompletionSchema), updateTaskCompletion);

export default router;
