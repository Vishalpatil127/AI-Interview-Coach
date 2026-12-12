/**
 * paginate.js
 *
 * Reusable pagination helper for Mongoose queries.
 *
 * Usage:
 *   const { skip, limit, page } = parsePagination(req.query);
 *   const [docs, total] = await Promise.all([
 *     Model.find(filter).sort(...).skip(skip).limit(limit).lean(),
 *     Model.countDocuments(filter),
 *   ]);
 *   return res.json(paginationMeta({ page, limit, total, docs }));
 */

const DEFAULT_PAGE  = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT     = 50;

/**
 * Parse and clamp page / limit from query params.
 * @param {object} query — req.query
 * @returns {{ page: number, limit: number, skip: number }}
 */
export function parsePagination(query = {}) {
  const page  = Math.max(1, parseInt(query.page,  10) || DEFAULT_PAGE);
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(query.limit, 10) || DEFAULT_LIMIT));
  const skip  = (page - 1) * limit;
  return { page, limit, skip };
}

/**
 * Build a consistent pagination envelope.
 * @param {{ page, limit, total, docs }} opts
 * @returns {object}
 */
export function paginationMeta({ page, limit, total, docs, key = 'data' }) {
  return {
    success:    true,
    [key]:      docs,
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
