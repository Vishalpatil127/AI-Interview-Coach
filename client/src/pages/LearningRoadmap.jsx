import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext.jsx';
import WorkspaceShell from '../components/WorkspaceShell.jsx';
import ConfirmationDialog from '../components/ConfirmationDialog.jsx';

const difficultyStyles = {
  easy: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
  medium: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
  hard: 'border-rose-500/25 bg-rose-500/10 text-rose-300',
};

function readError(response, data) {
  return data?.error || data?.message || `Request failed (${response.status})`;
}

export default function LearningRoadmap() {
  const { token } = useAuth();
  const [roadmap, setRoadmap] = useState(null);
  const [hasInterviewData, setHasInterviewData] = useState(false);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState('');
  const [error, setError] = useState('');
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const loadRoadmap = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/learning-roadmap', {
        headers: { Authorization: token ? `Bearer ${token}` : undefined },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(readError(response, data));
      setRoadmap(data.data?.roadmap || null);
      setHasInterviewData(Boolean(data.data?.hasInterviewData));
    } catch (loadError) {
      setError(loadError.message || 'Unable to load your learning roadmap.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadRoadmap();
  }, [loadRoadmap]);

  const completedCount = roadmap?.completedTasks || 0;
  const totalCount = roadmap?.totalTasks || 0;
  const progress = roadmap?.progressPercent || 0;
  const topics = useMemo(() => roadmap?.weakTopics || [], [roadmap]);

  const regenerate = async () => {
    if (completedCount > 0) {
      setConfirmRegenerate(true);
      return;
    }
    await performRegenerate();
  };

  const performRegenerate = async () => {
    setConfirmRegenerate(false);
    setRegenerating(true);
    setError('');
    try {
      const response = await fetch('/api/learning-roadmap/regenerate', {
        method: 'POST',
        headers: { Authorization: token ? `Bearer ${token}` : undefined },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(readError(response, data));
      setRoadmap(data.data?.roadmap || null);
      setHasInterviewData(Boolean(data.data?.hasInterviewData));
    } catch (regenerateError) {
      setError(regenerateError.message || 'Unable to regenerate your roadmap.');
    } finally {
      setRegenerating(false);
    }
  };

  const toggleTask = async (task) => {
    setUpdatingTaskId(task._id);
    setError('');
    try {
      const response = await fetch(`/api/learning-roadmap/tasks/${task._id}`, {
        method: 'PATCH',
        headers: {
          Authorization: token ? `Bearer ${token}` : undefined,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ completed: !task.completed }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(readError(response, data));
      setRoadmap(data.data?.roadmap || null);
    } catch (updateError) {
      setError(updateError.message || 'Unable to update task completion.');
    } finally {
      setUpdatingTaskId('');
    }
  };

  return (
    <WorkspaceShell>
    <div className="min-h-screen bg-[#070614] text-white">
      <header className="border-b border-white/8 bg-[#0b0920]/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8 sm:py-5">
          <Link to="/dashboard" className="text-sm font-medium text-slate-400 transition hover:text-white">
            ← Dashboard
          </Link>
          <span className="text-sm font-semibold tracking-wide text-slate-300">Personalized Learning</span>
          <button
            type="button"
            onClick={regenerate}
            disabled={regenerating || loading || !hasInterviewData}
            className="rounded-xl border border-indigo-400/25 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-sm"
          >
            {regenerating ? 'Updating…' : 'Regenerate plan'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-8 sm:py-12">
        <section className="relative overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-9"
          style={{ background: 'linear-gradient(135deg, rgba(99,102,241,.18), rgba(139,92,246,.11) 55%, rgba(6,182,212,.08))' }}>
          <div className="bg-grid absolute inset-0 opacity-30" />
          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[.2em] text-indigo-300">Built from your interview results</p>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Your learning roadmap</h1>
              <p className="mt-3 text-sm leading-6 text-slate-300 sm:text-base">
                Focused daily practice based on areas your interview performance identified for improvement.
              </p>
              {roadmap && (
                <p className="mt-4 inline-flex rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-slate-300">
                  Role focus: <span className="ml-1 font-semibold text-white">{roadmap.jobTitle}</span>
                  {roadmap.experienceLevel && <span className="ml-1 text-slate-400">· {roadmap.experienceLevel}</span>}
                </p>
              )}
            </div>
            {roadmap && (
              <div className="w-full rounded-2xl border border-white/10 bg-black/20 p-5 lg:max-w-xs">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Overall progress</p>
                    <p className="mt-1 text-3xl font-bold">{progress}<span className="text-lg text-slate-400">%</span></p>
                  </div>
                  <p className="pb-1 text-xs text-slate-400">{completedCount} of {totalCount} tasks</p>
                </div>
                <div role="progressbar" aria-label="Roadmap completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress} className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-cyan-400 transition-all duration-500" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}
          </div>
        </section>

        {error && (
          <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-5 py-4 text-sm text-rose-200 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            {!roadmap && <button type="button" onClick={loadRoadmap} className="font-semibold underline underline-offset-4">Try again</button>}
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((item) => <div key={item} className="h-52 animate-pulse rounded-3xl border border-white/8 bg-white/[.035]" />)}
          </div>
        ) : !roadmap ? (
          <section className="rounded-3xl border border-white/10 bg-white/[.035] px-6 py-12 text-center sm:px-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/20 bg-indigo-500/10 text-2xl">✦</div>
            <h2 className="mt-5 text-xl font-semibold text-white">
              {hasInterviewData ? 'No evidence-backed learning areas yet' : 'Complete an interview to get started'}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-400">
              {hasInterviewData
                ? 'Your saved interview results do not identify specific weak topics yet. Complete another interview with performance analysis to build a focused plan.'
                : 'Your roadmap is generated from real interview performance, not generic tasks. Complete a mock interview and we’ll identify what to work on.'}
            </p>
            <Link to="/dashboard" className="btn-primary mt-6 inline-flex rounded-xl px-5 py-3 text-sm font-semibold text-white">
              Go to dashboard
            </Link>
          </section>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-3xl border border-rose-400/15 bg-rose-500/[.045] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-semibold text-white">Focus areas</h2>
                  <span className="rounded-full bg-rose-400/10 px-2.5 py-1 text-xs text-rose-200">{topics.length} topics</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {topics.length ? topics.map((topic) => (
                    <span key={topic.topic} title={topic.rationale} className="rounded-xl border border-rose-400/15 bg-black/15 px-3 py-2 text-sm text-rose-100">
                      {topic.topic}
                    </span>
                  )) : <p className="text-sm text-slate-400">No current weak topics were identified.</p>}
                </div>
              </section>
              <section className="rounded-3xl border border-emerald-400/15 bg-emerald-500/[.045] p-5 sm:p-6">
                <h2 className="font-semibold text-white">Strengths to build on</h2>
                <div className="mt-4 flex flex-wrap gap-2">
                  {roadmap.strongTopics?.length ? roadmap.strongTopics.map((topic) => (
                    <span key={topic.topic} title={topic.rationale} className="rounded-xl border border-emerald-400/15 bg-black/15 px-3 py-2 text-sm text-emerald-100">
                      {topic.topic}
                    </span>
                  )) : <p className="text-sm text-slate-400">Keep practicing to build a stronger performance record.</p>}
                </div>
              </section>
            </div>

            <section>
              <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[.18em] text-indigo-300">Your next seven days</p>
                  <h2 className="mt-1 text-2xl font-bold">Daily learning tasks</h2>
                </div>
                <p className="max-w-xl text-sm leading-5 text-slate-400">{roadmap.summary}</p>
              </div>

              {roadmap.tasks?.length ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {roadmap.tasks.slice().sort((a, b) => a.day - b.day).map((task) => (
                    <motion.article
                      key={task._id}
                      layout
                      className={`rounded-3xl border p-5 transition-colors ${task.completed ? 'border-emerald-400/20 bg-emerald-500/[.045]' : 'border-white/10 bg-white/[.035]'}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Day {task.day}</p>
                          <h3 className="mt-2 text-lg font-semibold leading-snug text-white">{task.title}</h3>
                        </div>
                        <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${difficultyStyles[task.difficulty] || difficultyStyles.medium}`}>
                          {task.difficulty}
                        </span>
                      </div>
                      <p className="mt-3 text-sm leading-6 text-slate-400">{task.description}</p>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-indigo-400/15 bg-indigo-500/10 px-2.5 py-1 text-xs text-indigo-200">{task.topic}</span>
                        <span className="rounded-lg border border-white/10 bg-white/[.04] px-2.5 py-1 text-xs text-slate-300">{task.category}</span>
                        <span className="text-xs text-slate-500">{task.estimatedMinutes} min</span>
                      </div>
                      <div className="mt-5 border-t border-white/8 pt-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Learning objectives</p>
                        <ul className="mt-3 space-y-2">
                          {task.objectives.map((objective, index) => (
                            <li key={`${task._id}-objective-${index}`} className="flex gap-2 text-sm leading-5 text-slate-300">
                              <span className="mt-0.5 text-indigo-300">•</span><span>{objective}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <button
                        type="button"
                        aria-pressed={task.completed}
                        disabled={updatingTaskId === task._id}
                        onClick={() => toggleTask(task)}
                        className={`mt-5 flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition disabled:opacity-60 ${
                          task.completed
                            ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/15'
                            : 'border-white/10 bg-white/[.04] text-slate-200 hover:border-indigo-400/30 hover:bg-indigo-500/10'
                        }`}
                      >
                        <span aria-hidden="true">{task.completed ? '✓' : '○'}</span>
                        {updatingTaskId === task._id ? 'Saving…' : task.completed ? 'Completed' : 'Mark as completed'}
                      </button>
                    </motion.article>
                  ))}
                </div>
              ) : (
                <div className="rounded-3xl border border-emerald-400/15 bg-emerald-500/[.045] p-6 text-sm leading-6 text-slate-300">
                  No study tasks are recommended right now because your latest interview results did not identify specific weak topics. Your strengths are shown above.
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
    <ConfirmationDialog
      isOpen={confirmRegenerate}
      title="Regenerate your roadmap?"
      description="Your current learning tasks and completion progress may be replaced with a new plan."
      confirmLabel="Regenerate plan"
      onCancel={() => setConfirmRegenerate(false)}
      onConfirm={performRegenerate}
      danger
    />
    </WorkspaceShell>
  );
}
