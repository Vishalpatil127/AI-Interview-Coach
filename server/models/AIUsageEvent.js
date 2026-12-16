import mongoose from 'mongoose';

const aiUsageEventSchema = new mongoose.Schema({
  model: { type: String, required: true },
  feature: { type: String, required: true },
  outcome: { type: String, enum: ['success', 'failure'], required: true },
  promptTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  totalTokens: { type: Number, default: 0 },
  durationMs: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});

aiUsageEventSchema.index({ createdAt: -1 });
aiUsageEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('AIUsageEvent', aiUsageEventSchema);
