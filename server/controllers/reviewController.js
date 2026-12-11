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
    const reviews = await reviewService.getReviews();
    return ok(res, { reviews });
  } catch (err) {
    next(err);
  }
};
