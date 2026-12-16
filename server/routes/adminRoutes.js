import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import requireAdmin from '../middleware/requireAdmin.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  AdminActivityQuerySchema,
  AdminAiUsageQuerySchema,
  AdminReportsQuerySchema,
  AdminReportParamsSchema,
  AdminReviewsQuerySchema,
  AdminReviewParamsSchema,
  AdminUserParamsSchema,
  AdminUsersQuerySchema,
  ReportStatusSchema,
  ReviewVisibilitySchema,
  UserStatusSchema,
} from '../validators/adminSchemas.js';
import {
  getActivity,
  getAiUsage,
  getAuditLogs,
  getOverview,
  getReports,
  getReviews,
  getUsers,
  updateReportStatus,
  updateReviewVisibility,
  updateUserStatus,
} from '../controllers/adminController.js';

const router = express.Router();

router.use(authMiddleware, requireAdmin);

router.get('/overview', getOverview);
router.get('/users', validateQuery(AdminUsersQuerySchema), getUsers);
router.patch('/users/:userId/status', validateParams(AdminUserParamsSchema), validateBody(UserStatusSchema), updateUserStatus);
router.get('/reviews', validateQuery(AdminReviewsQuerySchema), getReviews);
router.patch('/reviews/:reviewId/visibility', validateParams(AdminReviewParamsSchema), validateBody(ReviewVisibilitySchema), updateReviewVisibility);
router.get('/reports', validateQuery(AdminReportsQuerySchema), getReports);
router.patch('/reports/:reportId/status', validateParams(AdminReportParamsSchema), validateBody(ReportStatusSchema), updateReportStatus);
router.get('/activity', validateQuery(AdminActivityQuerySchema), getActivity);
router.get('/audit-logs', validateQuery(AdminActivityQuerySchema), getAuditLogs);
router.get('/ai-usage', validateQuery(AdminAiUsageQuerySchema), getAiUsage);

export default router;
