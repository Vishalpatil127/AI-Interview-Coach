import mongoose from 'mongoose';
import LearningRoadmap from '../models/LearningRoadmap.js';
import { getLearningRoadmap, getRoadmapProgress } from '../services/learningRoadmapService.js';
import { ok, notFound } from '../utils/apiResponse.js';

export const getRoadmap = async (req, res, next) => {
  try {
    const result = await getLearningRoadmap(req.user.id);
    return ok(res, result);
  } catch (error) {
    next(error);
  }
};

export const regenerateRoadmap = async (req, res, next) => {
  try {
    const result = await getLearningRoadmap(req.user.id, { forceRegenerate: true });
    return ok(res, result, { message: 'Learning roadmap updated from your interview results.' });
  } catch (error) {
    next(error);
  }
};

export const updateTaskCompletion = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.taskId)) {
      return res.status(400).json({ success: false, error: 'Invalid task ID.' });
    }
    const roadmap = await LearningRoadmap.findOne({ userId: req.user.id });
    if (!roadmap) return notFound(res, 'Learning roadmap not found.');

    const task = roadmap.tasks.id(req.params.taskId);
    if (!task) return notFound(res, 'Learning task not found.');

    task.completed = req.body.completed;
    task.completedAt = task.completed ? new Date() : null;
    await roadmap.save();
    return ok(res, { roadmap: getRoadmapProgress(roadmap) });
  } catch (error) {
    next(error);
  }
};
