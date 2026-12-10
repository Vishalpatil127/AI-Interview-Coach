/**
 * sessionOwnership middleware
 *
 * Loads the InterviewSession identified by req.params.id OR req.params.sessionId,
 * verifies it belongs to the authenticated user (req.user.id), and attaches it
 * to req.session so downstream controllers never re-fetch it.
 *
 * Responses:
 *   400  — id param is not a valid ObjectId
 *   401  — no authenticated user (authMiddleware should have caught this first)
 *   403  — session exists but belongs to a different user
 *   404  — session not found
 */

import mongoose from 'mongoose';
import InterviewSession from '../models/InterviewSession.js';

const sessionOwnership = async (req, res, next) => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  // Accept either :id or :sessionId param names
  const rawId = req.params.id ?? req.params.sessionId;

  // Validate ObjectId format before hitting the DB — avoids CastError leaks
  if (!mongoose.Types.ObjectId.isValid(rawId)) {
    return res.status(400).json({ message: 'Invalid session ID format' });
  }

  try {
    const session = await InterviewSession.findById(rawId);

    if (!session) {
      return res.status(404).json({ message: 'Interview session not found' });
    }

    // Compare as strings to avoid ObjectId reference inequality
    if (session.userId.toString() !== String(userId)) {
      return res.status(403).json({ message: 'Forbidden: you do not own this session' });
    }

    // Attach session so controllers skip the duplicate DB round-trip
    req.interviewSession = session;
    next();
  } catch (err) {
    console.error('sessionOwnership middleware error:', err);
    return res.status(500).json({ message: 'Server error during ownership check' });
  }
};

export default sessionOwnership;
