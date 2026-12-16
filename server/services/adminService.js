import User from '../models/User.js';
import InterviewSession from '../models/InterviewSession.js';
import Review from '../models/Review.js';
import ContentReport from '../models/ContentReport.js';
import ActivityEvent from '../models/ActivityEvent.js';
import AIUsageEvent from '../models/AIUsageEvent.js';
import AdminAuditLog from '../models/AdminAuditLog.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function pagination(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function writeAudit({ actorId, requestId, action, entityType, entityId, previousValue, newValue }) {
  await AdminAuditLog.create({
    actorId,
    requestId: requestId || '',
    action,
    entityType,
    entityId,
    previousValue: previousValue || '',
    newValue: newValue || '',
  });
}

async function getUsageSummary(since) {
  const match = { createdAt: { $gte: since } };
  const [summary = {}, byModel, byFeature, byDay] = await Promise.all([
    AIUsageEvent.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          calls: { $sum: 1 },
          successfulCalls: { $sum: { $cond: [{ $eq: ['$outcome', 'success'] }, 1, 0] } },
          failedCalls: { $sum: { $cond: [{ $eq: ['$outcome', 'failure'] }, 1, 0] } },
          promptTokens: { $sum: '$promptTokens' },
          outputTokens: { $sum: '$outputTokens' },
          totalTokens: { $sum: '$totalTokens' },
          averageDurationMs: { $avg: '$durationMs' },
        },
      },
      { $project: { _id: 0, calls: 1, successfulCalls: 1, failedCalls: 1, promptTokens: 1, outputTokens: 1, totalTokens: 1, averageDurationMs: { $round: ['$averageDurationMs', 0] } } },
    ]),
    AIUsageEvent.aggregate([
      { $match: match },
      { $group: { _id: '$model', calls: { $sum: 1 }, totalTokens: { $sum: '$totalTokens' } } },
      { $sort: { calls: -1 } },
      { $project: { _id: 0, model: '$_id', calls: 1, totalTokens: 1 } },
    ]),
    AIUsageEvent.aggregate([
      { $match: match },
      { $group: { _id: '$feature', calls: { $sum: 1 }, failures: { $sum: { $cond: [{ $eq: ['$outcome', 'failure'] }, 1, 0] } } } },
      { $sort: { calls: -1 } },
      { $project: { _id: 0, feature: '$_id', calls: 1, failures: 1 } },
    ]),
    AIUsageEvent.aggregate([
      { $match: match },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, calls: { $sum: 1 }, totalTokens: { $sum: '$totalTokens' } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, date: '$_id', calls: 1, totalTokens: 1 } },
    ]),
  ]);
  return {
    ...summary,
    calls: summary.calls || 0,
    successfulCalls: summary.successfulCalls || 0,
    failedCalls: summary.failedCalls || 0,
    promptTokens: summary.promptTokens || 0,
    outputTokens: summary.outputTokens || 0,
    totalTokens: summary.totalTokens || 0,
    averageDurationMs: summary.averageDurationMs || 0,
    byModel,
    byFeature,
    byDay,
  };
}

export async function getOverview() {
  const since = new Date(Date.now() - 30 * DAY_MS);
  const [
    totalUsers,
    activeUsers,
    disabledUsers,
    adminUsers,
    newUsers,
    totalInterviews,
    interviewsByStatus,
    publishedReviews,
    hiddenReviews,
    openReports,
    resolvedReports,
    aiUsage,
    recentActivity,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ status: { $ne: 'disabled' } }),
    User.countDocuments({ status: 'disabled' }),
    User.countDocuments({ role: 'admin' }),
    User.countDocuments({ createdAt: { $gte: since } }),
    InterviewSession.countDocuments(),
    InterviewSession.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { status: '$status', sessionType: '$sessionType' }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $project: { _id: 0, status: '$_id.status', sessionType: '$_id.sessionType', count: 1 } },
    ]),
    Review.countDocuments({ $or: [{ visibility: 'published' }, { visibility: { $exists: false } }] }),
    Review.countDocuments({ visibility: 'hidden' }),
    ContentReport.countDocuments({ status: 'open' }),
    ContentReport.countDocuments({ status: { $in: ['resolved', 'dismissed'] } }),
    getUsageSummary(since),
    ActivityEvent.find()
      .sort({ createdAt: -1 })
      .limit(8)
      .select('userId method route statusCode createdAt')
      .populate('userId', 'name email')
      .lean(),
  ]);

  const sessionTotal30d = interviewsByStatus.reduce((sum, item) => sum + item.count, 0);
  return {
    users: { total: totalUsers, active: activeUsers, disabled: disabledUsers, admins: adminUsers, newLast30Days: newUsers },
    interviews: { total: totalInterviews, last30Days: sessionTotal30d, byStatus: interviewsByStatus },
    reviews: { published: publishedReviews, hidden: hiddenReviews },
    reports: { open: openReports, closed: resolvedReports },
    aiUsage,
    recentActivity,
  };
}

export async function getUsers({ page, limit, q, role, status }) {
  const filter = {};
  if (role === 'admin') filter.role = 'admin';
  if (role === 'user') filter.role = { $ne: 'admin' };
  if (status === 'disabled') filter.status = 'disabled';
  if (status === 'active') filter.status = { $ne: 'disabled' };
  if (q) {
    const search = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: search }, { email: search }];
  }
  const skip = (page - 1) * limit;
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('_id name email role status createdAt').lean(),
    User.countDocuments(filter),
  ]);
  return {
    users: users.map((user) => ({ ...user, role: user.role || 'user', status: user.status || 'active' })),
    pagination: pagination(page, limit, total),
  };
}

export async function getReviews({ page, limit, visibility }) {
  const filter = visibility === 'all'
    ? {}
    : visibility === 'published'
      ? { $or: [{ visibility: 'published' }, { visibility: { $exists: false } }] }
      : { visibility };
  const skip = (page - 1) * limit;
  const [reviews, total] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('_id userName rating message visibility createdAt').lean(),
    Review.countDocuments(filter),
  ]);
  return {
    reviews: reviews.map((review) => ({ ...review, visibility: review.visibility || 'published' })),
    pagination: pagination(page, limit, total),
  };
}

export async function getReports({ page, limit, status }) {
  const filter = status === 'all' ? {} : { status };
  const skip = (page - 1) * limit;
  const [reports, total] = await Promise.all([
    ContentReport.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('_id reporter targetType targetId reason details status createdAt reviewedAt')
      .populate('reporter', 'name email')
      .populate({ path: 'targetId', select: 'userName rating message visibility createdAt' })
      .lean(),
    ContentReport.countDocuments(filter),
  ]);
  return { reports, pagination: pagination(page, limit, total) };
}

export async function getActivity({ page, limit }) {
  const skip = (page - 1) * limit;
  const [activity, total] = await Promise.all([
    ActivityEvent.find().sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('userId method route statusCode createdAt')
      .populate('userId', 'name email')
      .lean(),
    ActivityEvent.countDocuments(),
  ]);
  return { activity, pagination: pagination(page, limit, total) };
}

export async function getAuditLogs({ page, limit }) {
  const skip = (page - 1) * limit;
  const [auditLogs, total] = await Promise.all([
    AdminAuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('actorId actorType action entityType entityId previousValue newValue requestId createdAt')
      .populate('actorId', 'name email')
      .lean(),
    AdminAuditLog.countDocuments(),
  ]);
  return { auditLogs, pagination: pagination(page, limit, total) };
}

export async function getAiUsage({ days }) {
  return getUsageSummary(new Date(Date.now() - days * DAY_MS));
}

export async function setUserStatus({ actorId, requestId, userId, status }) {
  const target = await User.findById(userId).select('_id role status');
  if (!target) throw httpError('User not found', 404);
  if (target.role === 'admin') throw httpError('Administrator accounts cannot be disabled from this dashboard', 409);

  const previousStatus = target.status || 'active';
  if (previousStatus === status) return { id: target._id, status, unchanged: true };

  const updated = await User.findOneAndUpdate(
    { _id: userId, role: { $ne: 'admin' } },
    { $set: { status }, $inc: { tokenVersion: 1 } },
    { new: true, runValidators: true }
  ).select('_id status');
  if (!updated) throw httpError('User status changed; reload and try again', 409);

  await writeAudit({
    actorId,
    requestId,
    action: status === 'disabled' ? 'user.disabled' : 'user.enabled',
    entityType: 'user',
    entityId: updated._id,
    previousValue: previousStatus,
    newValue: status,
  });
  return { id: updated._id, status: updated.status, unchanged: false };
}

export async function setReviewVisibility({ actorId, requestId, reviewId, visibility }) {
  const review = await Review.findById(reviewId).select('_id visibility');
  if (!review) throw httpError('Review not found', 404);
  const previousValue = review.visibility || 'published';
  if (previousValue === visibility) return { id: review._id, visibility, unchanged: true };

  review.visibility = visibility;
  await review.save();
  await writeAudit({
    actorId,
    requestId,
    action: 'review.visibility_changed',
    entityType: 'review',
    entityId: review._id,
    previousValue,
    newValue: visibility,
  });
  return { id: review._id, visibility: review.visibility, unchanged: false };
}

export async function setReportStatus({ actorId, requestId, reportId, status }) {
  const report = await ContentReport.findById(reportId).select('_id status');
  if (!report) throw httpError('Report not found', 404);
  const previousValue = report.status;
  if (previousValue === status) return { id: report._id, status, unchanged: true };

  report.status = status;
  report.reviewedBy = actorId;
  report.reviewedAt = new Date();
  await report.save();
  await writeAudit({
    actorId,
    requestId,
    action: 'report.status_changed',
    entityType: 'report',
    entityId: report._id,
    previousValue,
    newValue: status,
  });
  return { id: report._id, status: report.status, unchanged: false };
}

export async function createContentReport({ reporterId, targetType, targetId, reason, details }) {
  const review = await Review.findById(targetId).select('_id user visibility');
  if (!review || (review.visibility || 'published') !== 'published') {
    throw httpError('Review not found', 404);
  }
  if (review.user.toString() === reporterId) {
    throw httpError('You cannot report your own review', 403);
  }
  const existing = await ContentReport.exists({ reporter: reporterId, targetType, targetId });
  if (existing) throw httpError('You have already reported this review', 409);
  try {
    return await ContentReport.create({ reporter: reporterId, targetType, targetId, reason, details });
  } catch (error) {
    if (error.code === 11000) throw httpError('You have already reported this review', 409);
    throw error;
  }
}
