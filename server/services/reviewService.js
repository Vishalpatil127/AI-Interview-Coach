import Review from '../models/Review.js';

export async function createReview({ userId, userName, rating, message }) {
  if (!rating || !message) {
    const err = new Error('Rating and review message are required.');
    err.status = 400;
    throw err;
  }
  return Review.create({ user: userId, userName: userName || 'Anonymous', rating: Number(rating), message });
}

export async function getReviews({ page = 1, limit = 10 } = {}) {
  const skip  = (page - 1) * limit;
  const filter = { $or: [{ visibility: 'published' }, { visibility: { $exists: false } }] };
  const [reviews, total] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('_id userName rating message createdAt').lean(),
    Review.countDocuments(filter),
  ]);
  return {
    reviews: reviews.map(({ _id, userName, rating, message, createdAt }) => ({ _id, userName, rating, message, createdAt })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNext:    page * limit < total,
      hasPrev:    page > 1,
    },
  };
}
