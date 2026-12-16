import { z } from 'zod';

const pageFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
};
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');

export const AdminUsersQuerySchema = z.object({
  ...pageFields,
  q: z.string().trim().max(100).optional(),
  role: z.enum(['user', 'admin']).optional(),
  status: z.enum(['active', 'disabled']).optional(),
}).strict();

export const AdminReviewsQuerySchema = z.object({
  ...pageFields,
  visibility: z.enum(['all', 'published', 'hidden', 'removed']).default('all'),
}).strict();

export const AdminReportsQuerySchema = z.object({
  ...pageFields,
  status: z.enum(['all', 'open', 'resolved', 'dismissed']).default('open'),
}).strict();

export const AdminActivityQuerySchema = z.object({
  ...pageFields,
}).strict();

export const AdminAiUsageQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
}).strict();

export const AdminIdParamsSchema = z.object({ id: objectId }).strict();
export const AdminUserParamsSchema = z.object({ userId: objectId }).strict();
export const AdminReviewParamsSchema = z.object({ reviewId: objectId }).strict();
export const AdminReportParamsSchema = z.object({ reportId: objectId }).strict();

export const UserStatusSchema = z.object({
  status: z.enum(['active', 'disabled']),
}).strict();

export const ReviewVisibilitySchema = z.object({
  visibility: z.enum(['published', 'hidden', 'removed']),
}).strict();

export const ReportStatusSchema = z.object({
  status: z.enum(['open', 'resolved', 'dismissed']),
}).strict();

export const CreateReportSchema = z.object({
  targetType: z.literal('review'),
  targetId: objectId,
  reason: z.enum(['spam', 'harassment', 'inappropriate', 'privacy', 'other']),
  details: z.string().trim().max(500).optional().default(''),
}).strict();
