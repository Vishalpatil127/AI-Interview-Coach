import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import ConfirmationDialog from '../components/ConfirmationDialog.jsx';

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'reports', label: 'Reports' },
  { id: 'ai-usage', label: 'AI usage' },
  { id: 'activity', label: 'Activity' },
  { id: 'audit', label: 'Audit log' },
];

async function adminRequest(path, token, options = {}) {
  const response = await fetch(`/api/admin${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: token ? `Bearer ${token}` : '',
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || payload.message || `Request failed (${response.status})`);
  return payload.data ?? payload;
}

function StatCard({ label, value, detail, tone = 'indigo' }) {
  const tones = {
    indigo: 'border-indigo-400/15 from-indigo-500/10',
    cyan: 'border-cyan-400/15 from-cyan-500/10',
    emerald: 'border-emerald-400/15 from-emerald-500/10',
    amber: 'border-amber-400/15 from-amber-500/10',
    rose: 'border-rose-400/15 from-rose-500/10',
  };
  return (
    <article className={`rounded-2xl border bg-gradient-to-br ${tones[tone]} to-white/[.025] p-5`}>
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-white">{value ?? '—'}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </article>
  );
}

function StatusPill({ children, tone = 'slate' }) {
  const tones = {
    slate: 'border-white/10 bg-white/[.04] text-slate-300',
    green: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200',
    amber: 'border-amber-400/20 bg-amber-400/10 text-amber-200',
    rose: 'border-rose-400/20 bg-rose-400/10 text-rose-200',
    indigo: 'border-indigo-400/20 bg-indigo-400/10 text-indigo-200',
  };
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

function EmptyState({ title, description }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/[.025] px-5 py-12 text-center">
      <p className="text-base font-semibold text-white">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">{description}</p>
    </div>
  );
}

function PageControls({ pagination, page, onPage }) {
  if (!pagination || pagination.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-white/[.07] pt-4 text-sm">
      <p className="text-slate-500">Page {page} of {pagination.totalPages} · {pagination.total} records</p>
      <div className="flex gap-2">
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}
          className="rounded-lg border border-white/10 px-3 py-2 text-slate-300 hover:bg-white/[.04] disabled:cursor-not-allowed disabled:opacity-40">
          Previous
        </button>
        <button type="button" disabled={!pagination.hasNext} onClick={() => onPage(page + 1)}
          className="rounded-lg border border-white/10 px-3 py-2 text-slate-300 hover:bg-white/[.04] disabled:cursor-not-allowed disabled:opacity-40">
          Next
        </button>
      </div>
    </div>
  );
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

export default function AdminDashboard() {
  const { token, user, logout } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [listData, setListData] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingList, setLoadingList] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [reportStatusFilter, setReportStatusFilter] = useState('open');
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingAction, setPendingAction] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingOverview(true);
    adminRequest('/overview', token)
      .then((data) => { if (active) setOverview(data); })
      .catch((loadError) => { if (active) setError(loadError.message); })
      .finally(() => { if (active) setLoadingOverview(false); });
    return () => { active = false; };
  }, [token, reloadKey]);

  useEffect(() => {
    if (activeTab === 'overview') return undefined;
    let active = true;
    setLoadingList(true);
    setError('');
    const query = new URLSearchParams({ page: String(page), limit: '10' });
    let endpoint = `/${activeTab}`;
    if (activeTab === 'users') {
      endpoint += `?${query.toString()}${search ? `&q=${encodeURIComponent(search)}` : ''}`;
    } else if (activeTab === 'ai-usage') {
      endpoint = '/ai-usage?days=30';
    } else if (activeTab === 'audit') {
      endpoint = `/audit-logs?${query.toString()}`;
    } else if (activeTab === 'reports') {
      endpoint = `/reports?${query.toString()}&status=${reportStatusFilter}`;
    } else {
      endpoint += `?${query.toString()}`;
    }

    adminRequest(endpoint, token)
      .then((data) => { if (active) setListData(data); })
      .catch((loadError) => { if (active) setError(loadError.message); })
      .finally(() => { if (active) setLoadingList(false); });
    return () => { active = false; };
  }, [activeTab, page, search, reportStatusFilter, token, reloadKey]);

  const selectTab = (nextTab) => {
    setActiveTab(nextTab);
    setPage(1);
    setError('');
  };

  const askUserStatus = (account) => setPendingAction({
    type: 'user',
    id: account._id,
    value: account.status === 'disabled' ? 'active' : 'disabled',
    title: account.status === 'disabled' ? 'Re-enable this account?' : 'Disable this account?',
    description: account.status === 'disabled'
      ? 'The user can sign in again. Their previous access tokens remain invalid.'
      : 'The user will immediately lose access. Existing access tokens will be invalidated.',
    confirmLabel: account.status === 'disabled' ? 'Re-enable account' : 'Disable account',
    danger: account.status !== 'disabled',
  });

  const askReviewVisibility = (review, visibility) => setPendingAction({
    type: 'review',
    id: review._id,
    value: visibility,
    title: visibility === 'removed' ? 'Remove this review?' : visibility === 'hidden' ? 'Hide this review?' : 'Restore this review?',
    description: visibility === 'published'
      ? 'This review will be visible in the community again.'
      : 'This review will no longer appear in the public community feed.',
    confirmLabel: visibility === 'removed' ? 'Remove review' : visibility === 'hidden' ? 'Hide review' : 'Restore review',
    danger: visibility !== 'published',
  });

  const askReportStatus = (report, status) => setPendingAction({
    type: 'report',
    id: report._id,
    value: status,
    title: status === 'open' ? 'Reopen this report?' : status === 'dismissed' ? 'Dismiss this report?' : 'Resolve this report?',
    description: status === 'open'
      ? 'This report will return to the open moderation queue.'
      : 'This report will be marked as reviewed in the moderation queue.',
    confirmLabel: status === 'open' ? 'Reopen report' : status === 'dismissed' ? 'Dismiss report' : 'Resolve report',
    danger: status === 'dismissed',
  });

  const confirmAction = async () => {
    if (!pendingAction || actionLoading) return;
    setActionLoading(true);
    setError('');
    try {
      const { type, id, value } = pendingAction;
      const path = type === 'user'
        ? `/users/${id}/status`
        : type === 'review'
          ? `/reviews/${id}/visibility`
          : `/reports/${id}/status`;
      const property = type === 'user' ? 'status' : type === 'review' ? 'visibility' : 'status';
      await adminRequest(path, token, {
        method: 'PATCH',
        body: JSON.stringify({ [property]: value }),
      });
      setPendingAction(null);
      setReloadKey((key) => key + 1);
      toast.success('Admin action completed', 'The change was recorded in the audit log.');
    } catch (actionError) {
      setError(actionError.message);
      toast.error('Action failed', actionError.message);
    } finally {
      setActionLoading(false);
    }
  };

  const users = listData?.users || [];
  const reviews = listData?.reviews || [];
  const reports = listData?.reports || [];
  const activity = listData?.activity || [];
  const auditLogs = listData?.auditLogs || [];
  const usage = activeTab === 'ai-usage' ? listData : overview?.aiUsage;

  return (
    <div className="min-h-screen bg-[#070614] bg-grid text-white">
      <header className="sticky top-0 z-30 border-b border-white/[.08] bg-[#09081b]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-xs font-bold">AI</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">Interview Coach</p>
              <p className="text-xs text-indigo-300">Admin console</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-sm text-slate-400 sm:inline">{user?.name || 'Administrator'}</span>
            <Link to="/dashboard" className="hidden rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/[.04] sm:inline-flex">
              User workspace
            </Link>
            <button type="button" onClick={logout} className="rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/[.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-9">
        <section className="relative overflow-hidden rounded-3xl border border-indigo-400/15 p-5 sm:p-8"
          style={{ background: 'linear-gradient(135deg, rgba(99,102,241,.15), rgba(139,92,246,.09) 55%, rgba(6,182,212,.06))' }}>
          <div aria-hidden="true" className="bg-grid absolute inset-0 opacity-30" />
          <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.18em] text-indigo-300">Administration</p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Platform overview</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Review platform health and moderate community content. Private resumes, passwords, and interview answers are not shown here.</p>
            </div>
            <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="self-start rounded-xl border border-white/10 bg-black/10 px-3 py-2 text-sm text-slate-200 hover:bg-white/[.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
              Refresh data
            </button>
          </div>
        </section>

        {activeTab === 'overview' && (error || loadingOverview) && (
          <div className={`flex flex-col gap-3 rounded-2xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
            error ? 'border-rose-400/20 bg-rose-500/[.07] text-rose-100' : 'border-indigo-400/15 bg-indigo-500/[.06] text-indigo-100'
          }`} role={error ? 'alert' : 'status'}>
            <span>{error || 'Loading administrative data…'}</span>
            {error && <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="font-semibold underline underline-offset-4">Try again</button>}
          </div>
        )}

        <nav aria-label="Administration sections" className="grid grid-cols-2 gap-2 rounded-2xl border border-white/[.08] bg-white/[.025] p-2 sm:flex sm:flex-wrap">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-current={activeTab === tab.id ? 'page' : undefined}
              onClick={() => selectTab(tab.id)}
              className={`rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:px-4 ${
                activeTab === tab.id ? 'bg-indigo-500/20 text-indigo-100' : 'text-slate-400 hover:bg-white/[.04] hover:text-white'
              }`}
            >
              {tab.label}
              {tab.id === 'reports' && overview?.reports?.open > 0 && (
                <span className="ml-2 rounded-full bg-rose-400/15 px-2 py-0.5 text-xs text-rose-200">{overview.reports.open}</span>
              )}
            </button>
          ))}
        </nav>

        {activeTab === 'overview' ? (
          <div className="space-y-6">
            <section aria-label="Platform statistics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Registered users" value={overview?.users?.total} detail={`${overview?.users?.newLast30Days ?? 0} joined in 30 days`} />
              <StatCard label="Active accounts" value={overview?.users?.active} detail={`${overview?.users?.disabled ?? 0} disabled · ${overview?.users?.admins ?? 0} admins`} tone="emerald" />
              <StatCard label="Interview sessions" value={overview?.interviews?.total} detail={`${overview?.interviews?.last30Days ?? 0} in the last 30 days`} tone="cyan" />
              <StatCard label="Open reports" value={overview?.reports?.open} detail={`${overview?.reports?.closed ?? 0} reviewed`} tone={overview?.reports?.open ? 'rose' : 'indigo'} />
              <StatCard label="Published reviews" value={overview?.reviews?.published} detail={`${overview?.reviews?.hidden ?? 0} hidden`} tone="amber" />
              <StatCard label="AI API calls · 30 days" value={overview?.aiUsage?.calls} detail={`${overview?.aiUsage?.failedCalls ?? 0} failed`} />
              <StatCard label="AI tokens · 30 days" value={overview?.aiUsage?.totalTokens?.toLocaleString?.() ?? 0} detail={`${overview?.aiUsage?.averageDurationMs ?? 0} ms average`} tone="cyan" />
              <StatCard label="AI call success" value={`${overview?.aiUsage?.calls ? Math.round((overview.aiUsage.successfulCalls / overview.aiUsage.calls) * 100) : 0}%`} detail="Based on recorded Gemini requests" tone="emerald" />
            </section>

            <div className="grid gap-5 xl:grid-cols-2">
              <section className="rounded-3xl border border-white/8 bg-white/[.03] p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-white">Interview activity</h2>
                    <p className="mt-1 text-xs text-slate-500">Sessions created in the past 30 days</p>
                  </div>
                  <button type="button" onClick={() => selectTab('activity')} className="text-xs font-medium text-indigo-300 hover:text-indigo-200">View activity</button>
                </div>
                {overview?.interviews?.byStatus?.length ? (
                  <ul className="space-y-2">
                    {overview.interviews.byStatus.map((item) => (
                      <li key={`${item.status}-${item.sessionType}`} className="flex items-center justify-between gap-4 rounded-xl border border-white/[.06] bg-black/10 px-4 py-3 text-sm">
                        <span className="capitalize text-slate-300">{(item.sessionType || 'interview').replace(/-/g, ' ')} · {item.status || 'unknown'}</span>
                        <span className="font-semibold text-white">{item.count}</span>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState title="No interview sessions yet" description="Session counts will appear here as users complete interviews." />}
              </section>

              <section className="rounded-3xl border border-white/8 bg-white/[.03] p-5 sm:p-6">
                <div className="mb-4">
                  <h2 className="font-semibold text-white">Recent application activity</h2>
                  <p className="mt-1 text-xs text-slate-500">Route-level metadata only; request bodies and content are not recorded.</p>
                </div>
                {overview?.recentActivity?.length ? (
                  <ul className="space-y-2">
                    {overview.recentActivity.map((item) => (
                      <li key={item._id} className="flex flex-col gap-1 rounded-xl border border-white/[.06] bg-black/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <span className="min-w-0 truncate text-sm text-slate-200">{item.userId?.name || 'Former user'} · {item.method} {item.route}</span>
                        <span className="shrink-0 text-xs text-slate-500">{item.statusCode} · {formatDate(item.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState title="No activity recorded yet" description="Authenticated API activity will appear here." />}
              </section>
            </div>
          </div>
        ) : (
          <section aria-label={`${tabs.find((item) => item.id === activeTab)?.label} management`} className="space-y-4 rounded-3xl border border-white/8 bg-white/[.025] p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-semibold text-white">{tabs.find((item) => item.id === activeTab)?.label}</h2>
                <p className="mt-1 text-sm text-slate-400">
                  {activeTab === 'users' && 'Search registered accounts and disable abusive accounts.'}
                  {activeTab === 'reviews' && 'Hide, restore, or remove community reviews.'}
                  {activeTab === 'reports' && 'Review reports submitted by the community.'}
                  {activeTab === 'ai-usage' && 'Token counts and latency only; prompts and generated content are never stored.'}
                  {activeTab === 'activity' && 'Recent authenticated API route activity; no request payloads or private content.'}
                  {activeTab === 'audit' && 'Administrative state changes, including actor, target, and before/after status.'}
                </p>
              </div>
              {activeTab === 'users' && (
                <form
                  className="flex w-full gap-2 sm:max-w-md"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setPage(1);
                    setSearch(searchDraft.trim());
                  }}
                >
                  <label htmlFor="admin-user-search" className="sr-only">Search users by name or email</label>
                  <input id="admin-user-search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)}
                    placeholder="Search name or email" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400" />
                  <button type="submit" className="rounded-xl bg-indigo-500/20 px-4 py-2.5 text-sm font-semibold text-indigo-100 hover:bg-indigo-500/30">Search</button>
                </form>
              )}
              {activeTab === 'reports' && (
                <div>
                  <label htmlFor="admin-report-status" className="mb-1.5 block text-xs font-medium text-slate-400">Queue</label>
                  <select id="admin-report-status" value={reportStatusFilter} onChange={(event) => { setPage(1); setReportStatusFilter(event.target.value); }}
                    className="rounded-xl border border-white/10 bg-[#100e27] px-3 py-2.5 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                    <option value="open">Open reports</option>
                    <option value="resolved">Resolved</option>
                    <option value="dismissed">Dismissed</option>
                    <option value="all">All reports</option>
                  </select>
                </div>
              )}
            </div>

            {loadingList ? (
              <div role="status" aria-label={`Loading ${activeTab}`} className="flex items-center gap-3 rounded-2xl border border-white/[.06] bg-black/10 p-8 text-sm text-slate-400">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-300/30 border-t-indigo-300" />
                Loading…
              </div>
            ) : error ? (
              <div role="alert" className="rounded-2xl border border-rose-400/20 bg-rose-500/[.06] p-5 text-sm text-rose-100">
                {error}
                <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="ml-3 font-semibold underline underline-offset-4">Retry</button>
              </div>
            ) : (
              <>
                {activeTab === 'users' && (
                  users.length ? <div className="space-y-3">
                    {users.map((account) => (
                      <article key={account._id} className="flex flex-col gap-4 rounded-2xl border border-white/[.07] bg-black/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-white">{account.name || 'Unnamed account'}</p>
                          <p className="mt-1 break-all text-sm text-slate-400">{account.email}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <StatusPill tone={account.role === 'admin' ? 'indigo' : 'slate'}>{account.role}</StatusPill>
                            <StatusPill tone={account.status === 'disabled' ? 'rose' : 'green'}>{account.status}</StatusPill>
                            <span className="self-center text-xs text-slate-500">Joined {formatDate(account.createdAt)}</span>
                          </div>
                        </div>
                        {account.role !== 'admin' && (
                          <button type="button" onClick={() => askUserStatus(account)}
                            className={`rounded-xl border px-4 py-2.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 ${
                              account.status === 'disabled'
                                ? 'border-emerald-400/20 text-emerald-200 hover:bg-emerald-500/10 focus-visible:ring-emerald-300'
                                : 'border-rose-400/20 text-rose-200 hover:bg-rose-500/10 focus-visible:ring-rose-300'
                            }`}>
                            {account.status === 'disabled' ? 'Re-enable' : 'Disable account'}
                          </button>
                        )}
                      </article>
                    ))}
                    <PageControls pagination={listData?.pagination} page={page} onPage={setPage} />
                  </div> : <EmptyState title="No matching users" description="Try a different search term or refresh the user list." />
                )}

                {activeTab === 'reviews' && (
                  reviews.length ? <div className="space-y-3">
                    {reviews.map((review) => (
                      <article key={review._id} className="rounded-2xl border border-white/[.07] bg-black/10 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="font-medium text-white">{review.userName || 'Anonymous'} <span className="ml-2 text-amber-300">{review.rating}/5 ★</span></p>
                            <p className="mt-1 text-xs text-slate-500">{formatDate(review.createdAt)}</p>
                          </div>
                          <StatusPill tone={review.visibility === 'published' ? 'green' : review.visibility === 'removed' ? 'rose' : 'amber'}>{review.visibility || 'published'}</StatusPill>
                        </div>
                        <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-300">{review.message}</p>
                        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-white/[.06] pt-4">
                          {review.visibility !== 'published' && <button type="button" onClick={() => askReviewVisibility(review, 'published')} className="rounded-lg border border-emerald-400/20 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-500/10">Restore</button>}
                          {review.visibility === 'published' && <button type="button" onClick={() => askReviewVisibility(review, 'hidden')} className="rounded-lg border border-amber-400/20 px-3 py-2 text-xs text-amber-200 hover:bg-amber-500/10">Hide</button>}
                          {review.visibility !== 'removed' && <button type="button" onClick={() => askReviewVisibility(review, 'removed')} className="rounded-lg border border-rose-400/20 px-3 py-2 text-xs text-rose-200 hover:bg-rose-500/10">Remove</button>}
                        </div>
                      </article>
                    ))}
                    <PageControls pagination={listData?.pagination} page={page} onPage={setPage} />
                  </div> : <EmptyState title="No reviews found" description="Community reviews will appear here for moderation." />
                )}

                {activeTab === 'reports' && (
                  reports.length ? <div className="space-y-3">
                    {reports.map((report) => (
                      <article key={report._id} className="rounded-2xl border border-white/[.07] bg-black/10 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusPill tone={report.status === 'open' ? 'rose' : report.status === 'resolved' ? 'green' : 'slate'}>{report.status}</StatusPill>
                            <StatusPill tone="amber">{report.reason}</StatusPill>
                            <span className="text-xs text-slate-500">{formatDate(report.createdAt)}</span>
                          </div>
                          <p className="text-xs text-slate-400">Reported by {report.reporter?.name || report.reporter?.email || 'Unknown user'}</p>
                        </div>
                        {report.targetId ? (
                          <blockquote className="mt-4 rounded-xl border border-white/[.06] bg-white/[.025] p-4 text-sm leading-6 text-slate-200">
                            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Reported review by {report.targetId.userName || 'Anonymous'}</p>
                            {report.targetId.message}
                          </blockquote>
                        ) : <p className="mt-4 text-sm text-slate-400">The reported review is no longer available.</p>}
                        {report.details && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-400">Reporter details: {report.details}</p>}
                        {report.status === 'open' ? (
                          <div className="mt-4 flex justify-end gap-2 border-t border-white/[.06] pt-4">
                            <button type="button" onClick={() => askReportStatus(report, 'dismissed')} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/[.04]">Dismiss</button>
                            <button type="button" onClick={() => askReportStatus(report, 'resolved')} className="rounded-lg border border-emerald-400/20 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-500/10">Resolve</button>
                          </div>
                        ) : <div className="mt-4 flex justify-end border-t border-white/[.06] pt-4"><button type="button" onClick={() => askReportStatus(report, 'open')} className="rounded-lg border border-indigo-400/20 px-3 py-2 text-xs text-indigo-200 hover:bg-indigo-500/10">Reopen</button></div>}
                      </article>
                    ))}
                    <PageControls pagination={listData?.pagination} page={page} onPage={setPage} />
                  </div> : <EmptyState title="No reports in this queue" description="There are no open content reports to review." />
                )}

                {activeTab === 'ai-usage' && (
                  <div className="space-y-5">
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <StatCard label="Total calls" value={usage?.calls} detail={`${usage?.successfulCalls ?? 0} successful`} />
                      <StatCard label="Failed calls" value={usage?.failedCalls} tone="rose" />
                      <StatCard label="Prompt tokens" value={usage?.promptTokens?.toLocaleString?.() ?? 0} tone="cyan" />
                      <StatCard label="Output tokens" value={usage?.outputTokens?.toLocaleString?.() ?? 0} tone="indigo" />
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className="rounded-2xl border border-white/[.07] p-4">
                        <h3 className="font-medium text-white">Usage by model</h3>
                        {usage?.byModel?.length ? <ul className="mt-3 space-y-2">{usage.byModel.map((item) => <li key={item.model} className="flex justify-between gap-3 rounded-lg bg-white/[.025] px-3 py-2 text-sm"><span className="break-all text-slate-300">{item.model}</span><span className="shrink-0 text-slate-400">{item.calls} calls · {item.totalTokens.toLocaleString()} tokens</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">No AI calls recorded for this period.</p>}
                      </div>
                      <div className="rounded-2xl border border-white/[.07] p-4">
                        <h3 className="font-medium text-white">Usage by feature</h3>
                        {usage?.byFeature?.length ? <ul className="mt-3 space-y-2">{usage.byFeature.map((item) => <li key={item.feature} className="flex justify-between gap-3 rounded-lg bg-white/[.025] px-3 py-2 text-sm"><span className="text-slate-300">{item.feature}</span><span className="shrink-0 text-slate-400">{item.calls} calls · {item.failures} failed</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">No feature breakdown available.</p>}
                      </div>
                    </div>
                    <p className="text-xs leading-5 text-slate-500">Usage totals are retained for 180 days. No prompts, resumes, answers, or generated text are stored in usage records.</p>
                  </div>
                )}

                {activeTab === 'activity' && (
                  activity.length ? <div className="space-y-2">
                    {activity.map((item) => (
                      <article key={item._id} className="flex flex-col gap-2 rounded-xl border border-white/[.06] bg-black/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-slate-200">{item.userId?.name || 'Former user'} · {item.method} {item.route}</p>
                          <p className="mt-1 text-xs text-slate-500">{item.userId?.email || 'Account unavailable'} · {formatDate(item.createdAt)}</p>
                        </div>
                        <StatusPill tone={item.statusCode >= 400 ? 'amber' : 'green'}>{item.statusCode}</StatusPill>
                      </article>
                    ))}
                    <PageControls pagination={listData?.pagination} page={page} onPage={setPage} />
                  </div> : <EmptyState title="No activity to show" description="Activity is retained for 90 days and contains route metadata only." />
                )}

                {activeTab === 'audit' && (
                  auditLogs.length ? <div className="space-y-2">
                    {auditLogs.map((entry) => (
                      <article key={entry._id} className="rounded-xl border border-white/[.06] bg-black/10 px-4 py-3">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-sm font-medium text-white">{entry.action.replace(/[._]/g, ' ')}</p>
                          <p className="text-xs text-slate-500">{formatDate(entry.createdAt)}</p>
                        </div>
                        <p className="mt-1 break-all text-xs text-slate-400">
                          {entry.actorId?.name || (entry.actorType === 'system' ? 'System operator' : 'Former administrator')}
                          {' · '}{entry.entityType} {String(entry.entityId)}
                          {entry.previousValue && ` · ${entry.previousValue} → ${entry.newValue}`}
                        </p>
                      </article>
                    ))}
                    <PageControls pagination={listData?.pagination} page={page} onPage={setPage} />
                  </div> : <EmptyState title="No administrative changes yet" description="Moderation and account-status changes will be recorded here." />
                )}
              </>
            )}
          </section>
        )}
      </main>

      <ConfirmationDialog
        isOpen={Boolean(pendingAction)}
        title={pendingAction?.title || ''}
        description={pendingAction?.description || ''}
        confirmLabel={actionLoading ? 'Saving…' : pendingAction?.confirmLabel || 'Confirm'}
        onCancel={() => { if (!actionLoading) setPendingAction(null); }}
        onConfirm={confirmAction}
        danger={pendingAction?.danger}
      />
    </div>
  );
}
