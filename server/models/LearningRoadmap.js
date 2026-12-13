import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const TopicSchema = new Schema(
  {
    topic: { type: String, required: true },
    rationale: { type: String, required: true },
    sessionCount: { type: Number, default: 1 },
    sourceSessionIds: [{ type: Schema.Types.ObjectId, ref: 'InterviewSession' }],
  },
  { _id: false }
);

const TaskSchema = new Schema({
  day: { type: Number, required: true, min: 1, max: 7 },
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  topic: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true },
  difficulty: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
  estimatedMinutes: { type: Number, required: true, min: 10, max: 240 },
  objectives: { type: [String], required: true, validate: (items) => items.length >= 2 && items.length <= 4 },
  sourceSessionIds: [{ type: Schema.Types.ObjectId, ref: 'InterviewSession' }],
  completed: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
});

const LearningRoadmapSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    jobTitle: { type: String, required: true },
    experienceLevel: { type: String, default: '' },
    summary: { type: String, required: true },
    weakTopics: { type: [TopicSchema], default: [] },
    strongTopics: { type: [TopicSchema], default: [] },
    tasks: { type: [TaskSchema], default: [] },
    lastAnalyzedSessionId: { type: Schema.Types.ObjectId, ref: 'InterviewSession', required: true },
    generatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default model('LearningRoadmap', LearningRoadmapSchema);
