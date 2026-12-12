import { motion } from 'framer-motion';

/**
 * Pagination
 *
 * Props:
 *   page        — current page (1-based)
 *   totalPages  — total number of pages
 *   total       — total record count
 *   limit       — records per page
 *   onPage      — fn(newPage) called when user clicks a page button
 *   loading     — disables buttons while fetching
 */
export default function Pagination({ page, totalPages, total, limit, onPage, loading = false }) {
  if (!totalPages || totalPages <= 1) return null;

  const start = (page - 1) * limit + 1;
  const end   = Math.min(page * limit, total);

  /* Build page number list with ellipsis */
  function pageNumbers() {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages = [];
    if (page <= 4) {
      pages.push(1, 2, 3, 4, 5, '…', totalPages);
    } else if (page >= totalPages - 3) {
      pages.push(1, '…', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
    } else {
      pages.push(1, '…', page - 1, page, page + 1, '…', totalPages);
    }
    return pages;
  }

  const btnBase = 'h-8 w-8 rounded-xl text-xs font-medium transition-all duration-150 flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed';
  const activeBtn = `${btnBase} bg-indigo-600 text-white shadow-glow-sm`;
  const inactiveBtn = `${btnBase} border border-white/10 text-slate-400 hover:border-indigo-500/40 hover:text-white`;
  const arrowBtn = `${btnBase} border border-white/10 text-slate-400 hover:border-white/20 hover:text-white px-3 w-auto`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 px-1"
    >
      {/* Record count */}
      <p className="text-xs text-slate-500 order-2 sm:order-1">
        Showing <span className="text-slate-300 font-medium">{start}–{end}</span> of{' '}
        <span className="text-slate-300 font-medium">{total}</span> results
      </p>

      {/* Controls */}
      <div className="flex items-center gap-1 order-1 sm:order-2">
        {/* Prev */}
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1 || loading}
          className={arrowBtn}
        >
          ← Prev
        </button>

        {pageNumbers().map((p, i) =>
          p === '…' ? (
            <span key={`ellipsis-${i}`} className="h-8 w-6 flex items-center justify-center text-slate-600 text-xs">…</span>
          ) : (
            <button
              key={p}
              onClick={() => onPage(p)}
              disabled={loading}
              className={p === page ? activeBtn : inactiveBtn}
            >
              {p}
            </button>
          )
        )}

        {/* Next */}
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= totalPages || loading}
          className={arrowBtn}
        >
          Next →
        </button>
      </div>
    </motion.div>
  );
}
