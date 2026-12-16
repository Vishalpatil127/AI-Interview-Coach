/**
 * authService.js
 *
 * Business logic for authentication operations.
 * Controllers call these functions — they never touch req/res directly.
 *
 * Extracted from authController.js to separate business logic from HTTP handling.
 */

import bcrypt           from 'bcryptjs';
import crypto           from 'crypto';
import jwt              from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import User             from '../models/User.js';
import { sendPasswordResetEmail } from './emailService.js';

const JWT_EXPIRES_IN         = '7d';
const RESET_TOKEN_EXPIRES_MS = 30 * 60 * 1000; // 30 minutes
export const MIN_PASSWORD_LENGTH = 8;

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClient   = googleClientId ? new OAuth2Client(googleClientId) : null;

/** Format a user object for API responses — never includes password or tokens */
export function formatUser(user) {
  return {
    id:        user._id?.toString(),
    name:      user.name      || '',
    email:     user.email     || '',
    role:      user.role      || 'user',
    status:    user.status    || 'active',
    headline:  user.headline  || '',
    location:  user.location  || '',
    bio:       user.bio       || '',
    phone:     user.phone     || '',
  };
}

function formatProfile(user) {
  const { role, status, ...profile } = formatUser(user);
  return profile;
}

/** Create a signed JWT for the given userId */
export function createToken(userId, tokenVersion = 0) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return jwt.sign({ id: userId, tokenVersion }, secret, { expiresIn: JWT_EXPIRES_IN });
}

/**
 * registerUser — creates a new user
 * @throws {Error} with .status 409 if email already registered
 */
export async function registerUser({ name, email, password }) {
  const existing = await User.findOne({ email: email.toLowerCase().trim() });
  if (existing) {
    const err = new Error('Email already registered');
    err.status = 409;
    throw err;
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email: email.toLowerCase().trim(), password: hashedPassword });
  const token = createToken(user._id.toString(), user.tokenVersion ?? 0);
  return { token, user: formatUser(user) };
}

/**
 * loginUser — validates credentials
 * @throws {Error} with .status 401 if invalid
 */
export async function loginUser({ email, password }) {
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+tokenVersion');
  if (!user || !user.password) {
    const err = new Error('Invalid credentials');
    err.status = 401;
    throw err;
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    const err = new Error('Invalid credentials');
    err.status = 401;
    throw err;
  }

  if ((user.status || 'active') !== 'active') {
    const err = new Error('This account has been disabled');
    err.status = 403;
    throw err;
  }

  const token = createToken(user._id.toString(), user.tokenVersion ?? 0);
  return { token, user: formatUser(user) };
}

/**
 * googleSignIn — verify Google ID token and upsert user
 * @throws {Error} with .status 401 if token invalid
 */
export async function googleSignIn(idToken) {
  if (!googleClientId || !googleClient) {
    const err = new Error('Google sign-in is not configured on the server');
    err.status = 500;
    throw err;
  }

  const ticket  = await googleClient.verifyIdToken({ idToken, audience: googleClientId });
  const payload = ticket.getPayload();
  const { email, email_verified: verified, sub: googleId, name = '' } = payload || {};

  if (!email || !verified || !googleId) {
    const err = new Error('Unable to verify Google account');
    err.status = 401;
    throw err;
  }

  let user = await User.findOne({ email }).select('+tokenVersion');
  if (!user) {
    user = await User.create({ name, email, googleId, password: null });
  } else if (!user.googleId) {
    user.googleId = googleId;
    await user.save();
  }

  if ((user.status || 'active') !== 'active') {
    const err = new Error('This account has been disabled');
    err.status = 403;
    throw err;
  }

  const token = createToken(user._id.toString(), user.tokenVersion ?? 0);
  return { token, user: formatUser(user) };
}

/**
 * getUserProfile — returns formatted user object
 * @throws {Error} with .status 404 if not found
 */
export async function getUserProfile(userId) {
  const user = await User.findById(userId).select('name email headline location bio phone');
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }
  return formatProfile(user);
}

/**
 * updateUserProfile — applies partial updates and returns formatted user
 */
export async function updateUserProfile(userId, updates) {
  const user = await User.findById(userId);
  if (!user) {
    const err = new Error('User not found');
    err.status = 404;
    throw err;
  }

  const allowed = ['name', 'headline', 'location', 'bio', 'phone'];
  for (const field of allowed) {
    if (updates[field] !== undefined) user[field] = updates[field];
  }

  await user.save();
  return formatProfile(user);
}

/**
 * requestPasswordReset — generates hashed token, emails reset link
 * Always resolves (generic message regardless of email existence)
 */
export async function requestPasswordReset(email) {
  const GENERIC = 'If an account with that email exists, a password reset link has been sent.';

  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) return GENERIC;

  const rawToken    = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

  user.resetPasswordToken   = hashedToken;
  user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_EXPIRES_MS);
  await user.save();

  const clientBaseUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const resetUrl      = `${clientBaseUrl}/reset-password?token=${rawToken}`;

  try {
    await sendPasswordResetEmail({ to: user.email, resetUrl });
  } catch (emailErr) {
    // Roll back token if email fails
    user.resetPasswordToken   = null;
    user.resetPasswordExpires = null;
    await user.save();
    console.error('[authService] Reset email failed:', emailErr.message);
    const err = new Error('Failed to send reset email. Please try again.');
    err.status = 500;
    throw err;
  }

  return GENERIC;
}

/**
 * resetPassword — verifies token, updates password, invalidates token
 * @throws {Error} with .status 400 if token invalid/expired
 */
export async function resetPassword(rawToken, newPassword) {
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

  const user = await User.findOne({
    resetPasswordToken:   hashedToken,
    resetPasswordExpires: { $gt: new Date() },
  }).select('+tokenVersion');

  if (!user) {
    const err = new Error('This reset link is invalid or has expired. Please request a new one.');
    err.status = 400;
    throw err;
  }

  user.password             = await bcrypt.hash(newPassword, 12);
  user.tokenVersion         = (user.tokenVersion || 0) + 1;
  user.resetPasswordToken   = null;
  user.resetPasswordExpires = null;
  await user.save();
}
