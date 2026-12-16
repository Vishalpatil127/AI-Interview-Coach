import * as adminService from '../services/adminService.js';
import { created, ok } from '../utils/apiResponse.js';

const handle = (operation) => async (req, res, next) => {
  try {
    return await operation(req, res);
  } catch (error) {
    return next(error);
  }
};

export const getOverview = handle(async (_req, res) => ok(res, await adminService.getOverview()));
export const getUsers = handle(async (req, res) => ok(res, await adminService.getUsers(req.query)));
export const getReviews = handle(async (req, res) => ok(res, await adminService.getReviews(req.query)));
export const getReports = handle(async (req, res) => ok(res, await adminService.getReports(req.query)));
export const getActivity = handle(async (req, res) => ok(res, await adminService.getActivity(req.query)));
export const getAuditLogs = handle(async (req, res) => ok(res, await adminService.getAuditLogs(req.query)));
export const getAiUsage = handle(async (req, res) => ok(res, await adminService.getAiUsage(req.query)));

export const updateUserStatus = handle(async (req, res) => ok(res, await adminService.setUserStatus({
  actorId: req.user.id,
  requestId: req.id,
  userId: req.params.userId,
  status: req.body.status,
})));

export const updateReviewVisibility = handle(async (req, res) => ok(res, await adminService.setReviewVisibility({
  actorId: req.user.id,
  requestId: req.id,
  reviewId: req.params.reviewId,
  visibility: req.body.visibility,
})));

export const updateReportStatus = handle(async (req, res) => ok(res, await adminService.setReportStatus({
  actorId: req.user.id,
  requestId: req.id,
  reportId: req.params.reportId,
  status: req.body.status,
})));

export const createReport = handle(async (req, res) => created(res, {
  report: await adminService.createContentReport({
    reporterId: req.user.id,
    ...req.body,
  }),
}, { message: 'Report submitted for review' }));
