import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Pagination from './Pagination.jsx';

const STARS = [5, 4, 3, 2, 1];

function StarRating({ value, onChange }) {
  const [hovered, setHovered] = useState(0);
  return (
    <div className="flex items-center gap-1">
      {STARS.slice().reverse().map((star) => (
        <button key={star} type="button"
        aria-label={`${star} star${star === 1 ? '' : 's'}`}
        aria-pressed={value === star}
          onMouseEnter={() => setHovered(star)}
          onMouseLeave={() => setHovered(0)}
          onClick={() => onChange(star)}
          className="text-2xl transition-transform hover:scale-110">
          <span className={(hovered || value) >= star ? 'text-amber-400' : 'text-white/15'}>★</span>
        </button>
      ))}
      <span className="ml-2 text-sm text-slate-400">{value} / 5</span>
    </div>
  );
}

export default function ReviewSection() {
  const { token } = useAuth();
  const toast     = useToast();
  const [reviews, setReviews]   = useState([]);
  const [rating, setRating]     = useState(5);
  const [message, setMessage]   = useState('');
  const [loading, setLoading]   = useState(false);
  const [focused, setFocused]   = useState(false);
  const [reportingReviewId, setReportingReviewId] = useState('');
  const [reportReason, setReportReason] = useState('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [sendingReport, setSendingReport] = useState(false);
  const [reportedIds, setReportedIds] = useState([]);

  // Pagination state
  const [page, setPage]           = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal]         = useState(0);
  const [pageLoading, setPageLoading] = useState(false);
  const LIMIT = 10;

  async function loadReviews(p = 1) {
    setPageLoading(true);
    try {
      const res  = await fetch(`/api/reviews?page=${p}&limit=${LIMIT}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Failed to load reviews');
      setReviews(data.reviews || []);
      setTotal(data.pagination?.total ?? 0);
      setTotalPages(data.pagination?.totalPages ?? 1);
    } catch (err) {
      toast.error('Could not load reviews', err.message);
    } finally {
      setPageLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;
    loadReviews(page);
    return () => { mounted = false; };
  }, [page]);

  const handlePageChange = (newPage) => {
    setPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim()) { toast.warning('Review empty', 'Please write something before submitting.'); return; }
    setLoading(true);
    try {
      const res  = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : undefined },
        body: JSON.stringify({ rating, message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Failed to submit review');
      // Go to page 1 to see the new review at the top
      setPage(1);
      await loadReviews(1);
      setMessage(''); setRating(5);
      toast.success('Review submitted! 🙏', 'Thanks for sharing your feedback.');
    } catch (err) {
      toast.error('Submit failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleReportSubmit = async (event, reviewId) => {
    event.preventDefault();
    setSendingReport(true);
    try {
      const response = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : undefined },
        body: JSON.stringify({
          targetType: 'review',
          targetId: reviewId,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || data.message || 'Could not submit report');
      setReportedIds((previous) => [...previous, reviewId]);
      setReportingReviewId('');
      setReportDetails('');
      toast.success('Report submitted', 'A moderator will review this content.');
    } catch (error) {
      toast.error('Report failed', error.message);
    } finally {
      setSendingReport(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* submit form */}
      <div className="rounded-3xl border border-white/8 p-6 sm:p-8" style={{ background: 'rgba(255,255,255,0.03)' }}>
        <h2 className="text-lg font-semibold text-white mb-1">Share your review</h2>
        <p className="text-slate-500 text-sm mb-6">Tell us what you think and help us improve.</p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">Rating</p>
            <div role="group" aria-label="Review rating">
              <StarRating value={rating} onChange={setRating} />
            </div>
          </div>

          <div>
            <label htmlFor="community-review-message" className="mb-2 block text-xs font-medium uppercase tracking-wider text-slate-400">Your Review</label>
            <div className={`rounded-2xl transition-all duration-200 ${focused ? 'ring-2 ring-indigo-500/30' : ''}`}>
              <textarea id="community-review-message" value={message} onChange={(e) => setMessage(e.target.value)} rows={4}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                placeholder="Share your experience with Interview Coach..."
                className="w-full rounded-2xl border border-white/10 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500/60 transition-all resize-none"
                style={{ background: 'rgba(255,255,255,0.06)' }} />
            </div>
          </div>

          <motion.button type="submit" disabled={loading || !token} whileTap={{ scale: 0.98 }}
            className="btn-primary rounded-2xl px-6 py-3 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed">
            {loading
              ? <span className="flex items-center gap-2"><span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />Submitting...</span>
              : '✉ Submit Review'}
          </motion.button>

          {!token && <p className="text-xs text-slate-500">You must be logged in to submit a review.</p>}
        </form>
      </div>

      {/* reviews list */}
      <div className="space-y-4">
        {pageLoading ? (
          <div className="flex items-center justify-center py-12 gap-3">
            <div className="h-5 w-5 rounded-full border-2 border-indigo-500/30 border-t-indigo-400 animate-spin" />
            <span className="text-slate-500 text-sm">Loading reviews...</span>
          </div>
        ) : reviews.length ? (
          <>
            {reviews.map((review, i) => (
              <motion.div key={review._id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                className="rounded-3xl border border-white/8 p-5" style={{ background: 'rgba(255,255,255,0.03)' }}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-bold text-sm">
                      {review.userName?.[0]?.toUpperCase() || 'U'}
                    </div>
                    <div>
                      <p className="font-semibold text-white text-sm">{review.userName}</p>
                      <p className="text-xs text-slate-500">{new Date(review.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                    {Array.from({ length: 5 }).map((_, j) => (
                      <span key={j} className={`text-sm ${j < review.rating ? 'text-amber-400' : 'text-white/15'}`}>★</span>
                    ))}
                  </div>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{review.message}</p>
                <div className="mt-4 flex justify-end">
                  {reportedIds.includes(review._id) ? (
                    <span className="text-xs text-emerald-300" role="status">Report submitted</span>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={reportingReviewId === review._id}
                      aria-controls={`report-review-${review._id}`}
                      onClick={() => {
                        setReportingReviewId((current) => current === review._id ? '' : review._id);
                        setReportDetails('');
                      }}
                      className="rounded-lg px-3 py-2 text-xs text-slate-400 transition hover:bg-white/[.04] hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                    >
                      {reportingReviewId === review._id ? 'Cancel report' : 'Report review'}
                    </button>
                  )}
                </div>
                {reportingReviewId === review._id && (
                  <form
                    id={`report-review-${review._id}`}
                    onSubmit={(event) => handleReportSubmit(event, review._id)}
                    className="mt-3 grid gap-3 rounded-2xl border border-white/8 bg-black/10 p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end"
                  >
                    <div>
                      <label htmlFor={`report-reason-${review._id}`} className="mb-1.5 block text-xs font-medium text-slate-400">Reason</label>
                      <select
                        id={`report-reason-${review._id}`}
                        value={reportReason}
                        onChange={(event) => setReportReason(event.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#100e27] px-3 py-2.5 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                      >
                        <option value="spam">Spam</option>
                        <option value="harassment">Harassment</option>
                        <option value="inappropriate">Inappropriate content</option>
                        <option value="privacy">Privacy concern</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`report-details-${review._id}`} className="mb-1.5 block text-xs font-medium text-slate-400">Details (optional)</label>
                      <textarea
                        id={`report-details-${review._id}`}
                        value={reportDetails}
                        onChange={(event) => setReportDetails(event.target.value)}
                        maxLength={500}
                        rows={2}
                        className="w-full resize-y rounded-xl border border-white/10 bg-[#100e27] px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                        placeholder="Add context for the moderators"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={sendingReport}
                      className="rounded-xl bg-rose-500/15 px-4 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                    >
                      {sendingReport ? 'Sending…' : 'Submit report'}
                    </button>
                  </form>
                )}
              </motion.div>
            ))}
            <Pagination
              page={page}
              totalPages={totalPages}
              total={total}
              limit={LIMIT}
              onPage={handlePageChange}
              loading={pageLoading}
            />
          </>
        ) : (
          <div className="rounded-3xl border border-white/8 p-10 text-center" style={{ background: 'rgba(255,255,255,0.02)' }}>
            <p className="text-3xl mb-3">💬</p>
            <p className="text-slate-500 text-sm">No reviews yet. Be the first!</p>
          </div>
        )}
      </div>
    </div>
  );
}
