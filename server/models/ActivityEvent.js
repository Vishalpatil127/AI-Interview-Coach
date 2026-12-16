import mongoose from 'mongoose';

const activityEventSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  method: { type: String, required: true },
  route: { type: String, required: true },
  statusCode: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});

activityEventSchema.index({ createdAt: -1 });
activityEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('ActivityEvent', activityEventSchema);
