/**
 * reviewController.js
 *
 * Thin HTTP handler — delegates to reviewService.
 */

import * as reviewService from '../services/reviewService.js';
import { ok, created } from '../utils/apiResponse.js';

export const createReview = async (req, res, next) => {
  try {
    const { rating, message } = req.body;
    const review = await reviewService.createReview({
      userId:   req.user.id,
      userName: req.user.name,
      rating,
      message,
    });
    return created(res, { review });
  } catch (err) {
    next(err);
  }
};

export const getReviews = async (req, res, next) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page,  10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const result = await reviewService.getReviews({ page, limit });
    return res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};
