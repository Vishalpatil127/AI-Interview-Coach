/**
 * RefreshToken model
 *
 * Stores hashed refresh tokens server-side so they can be invalidated on logout
 * or rotation. The raw token is sent to the client; only the SHA-256 hash lives here.
 *
 * TTL index: MongoDB automatically deletes expired documents.
 */
import mongoose from 'mongoose';
import crypto   from 'crypto';

const RefreshTokenSchema = new mongoose.Schema({
  userId:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash:  { type: String, required: true, unique: true },
  expiresAt:  { type: Date, required: true },
  createdAt:  { type: Date, default: Date.now },
});

// Auto-delete expired documents
RefreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** Hash a raw token before DB operations */
RefreshTokenSchema.statics.hash = (raw) =>
  crypto.createHash('sha256').update(raw).digest('hex');

/** Create and persist a new refresh token for a user */
RefreshTokenSchema.statics.generate = async function (userId, lifetimeMs) {
  const raw       = crypto.randomBytes(40).toString('hex');
  const tokenHash = RefreshTokenSchema.statics.hash(raw);
  const expiresAt = new Date(Date.now() + lifetimeMs);
  await this.create({ userId, tokenHash, expiresAt });
  return raw; // only the raw token leaves the server — via HttpOnly cookie
};

const RefreshToken = mongoose.model('RefreshToken', RefreshTokenSchema);
export default RefreshToken;
