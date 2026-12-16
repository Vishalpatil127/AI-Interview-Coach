import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';
import ActivityEvent from '../models/ActivityEvent.js';
import { childLogger } from '../utils/logger.js';

dotenv.config();

const log = childLogger('authMiddleware');

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authorization token missing or malformed' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ message: 'Authorization token missing' });
  }

  let payload;
  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    payload = jwt.verify(token, secret);
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  const userId = payload.id || payload.userId;
  if (!mongoose.isValidObjectId(userId)) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  try {
    const account = await User.findById(userId)
      .select('_id name email role status +tokenVersion')
      .lean();

    if (!account || (payload.tokenVersion ?? 0) !== (account.tokenVersion ?? 0)) {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }
    if ((account.status || 'active') !== 'active') {
      return res.status(403).json({ message: 'This account has been disabled' });
    }

    req.user = {
      id: account._id.toString(),
      name: account.name || '',
      email: account.email,
      role: account.role || 'user',
    };

    res.once('finish', () => {
      const route = req.route?.path
        ? `${req.baseUrl || ''}${req.route.path}`
        : (req.baseUrl || '/api');
      ActivityEvent.create({
        userId: account._id,
        method: req.method,
        route,
        statusCode: res.statusCode,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      }).catch((error) => {
        log.warn({ err: error, route }, 'Could not persist application activity');
      });
    });

    return next();
  } catch (error) {
    return next(error);
  }
};

export default authMiddleware;
