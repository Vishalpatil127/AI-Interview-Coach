import mongoose from 'mongoose';

const adminAuditLogSchema = new mongoose.Schema({
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actorType: { type: String, enum: ['admin', 'system'], default: 'admin' },
  action: { type: String, required: true },
  entityType: { type: String, enum: ['user', 'review', 'report'], required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  previousValue: { type: String, default: '' },
  newValue: { type: String, default: '' },
  requestId: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

adminAuditLogSchema.index({ createdAt: -1 });
adminAuditLogSchema.index({ actorId: 1, createdAt: -1 });

export default mongoose.model('AdminAuditLog', adminAuditLogSchema);
