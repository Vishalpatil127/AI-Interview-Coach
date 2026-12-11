/**
 * reviewService.js
 *
 * Business logic for community reviews.
 * Extracted from reviewController.js.
 */

import Review from '../models/Review.js';

export async function createReview({ userId, userName, rating, message }) {
  if (!rating || !message) {
    const err = new Error('Rating and review message are required.');
    err.status = 400;
    throw err;
  }

  const review = await Review.create({
    user:     userId,
    userName: userName || 'Anonymous',
    rating:   Number(rating),
    message,
  });

  return review;
}

export async function getReviews({ limit = 20 } = {}) {
  return Review.find().sort({ createdAt: -1 }).limit(limit);
}
