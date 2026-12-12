import { z } from 'zod';

export const PaginationSchema = z.object({
  page:  z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
}).passthrough(); // allow other query params (e.g. filters) to pass through
