import mongoose from 'mongoose';

const contentReportSchema = new mongoose.Schema({
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  targetType: { type: String, enum: ['review'], required: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Review', required: true },
  reason: {
    type: String,
    enum: ['spam', 'harassment', 'inappropriate', 'privacy', 'other'],
    required: true,
  },
  details: { type: String, trim: true, maxlength: 500, default: '' },
  status: { type: String, enum: ['open', 'resolved', 'dismissed'], default: 'open' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true });

contentReportSchema.index({ status: 1, createdAt: -1 });
contentReportSchema.index({ reporter: 1, targetType: 1, targetId: 1 }, { unique: true });

export default mongoose.model('ContentReport', contentReportSchema);
