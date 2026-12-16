import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell, Tooltip, CartesianGrid, XAxis, YAxis } from 'recharts';
import { InterviewSkeleton } from '../components/Skeleton.jsx';

const pageVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: 'easeOut' } },
  exit: { opacity: 0, y: -20, transition: { duration: 0.25, ease: 'easeIn' } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
};

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${minutes}:${String(remaining).padStart(2, '0')}`;
}

export default function InterviewPage() {
  const { sessionId } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [session, setSession] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/interviews/${sessionId}`, {
          headers: { Authorization: token ? `Bearer ${token}` : undefined },
        });
        if (!res.ok) {
          const txt = await res.text();
          throw new Error(txt || `Failed to fetch session (${res.status})`);
        }
        const data = await res.json();
        if (!mounted) return;
        const payload = data?.session || data;
        setSession(payload);
        const initAnswers = (payload.questions || []).map((q) => ({
          questionId: q.id ?? q._id ?? null,
          questionText: q.question || '',
          selectedIndex: null,
          selectedAnswer: '',
        }));
        setAnswers(initAnswers);
        setCurrentIndex(0);
        setSecondsRemaining(payload.timerSeconds ?? 900);
        // load recent performance history for charts
        try {
          const hres = await fetch('/api/interviews/history', {
            headers: { Authorization: token ? `Bearer ${token}` : undefined },
          });
          if (hres.ok) {
            const hdata = await hres.json();
            if (mounted) setHistory(hdata.sessions || []);
          }
        } catch (e) {
          // ignore history errors
        }
      } catch (err) {
        if (mounted) setError(err.message || 'Failed to load session');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => { mounted = false; };
  }, [sessionId, token, reloadKey]);

  useEffect(() => {
    if (!session || secondsRemaining <= 0) return;
    const intervalId = window.setInterval(() => {
      setSecondsRemaining((seconds) => {
        if (seconds <= 1) {
          window.clearInterval(intervalId);
          return 0;
        }
        return seconds - 1;
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [session, secondsRemaining]);

  useEffect(() => {
    if (secondsRemaining !== 0) return;
    if (!session || loading) return;
    handleSubmit();
  }, [secondsRemaining]);

  const updateSelection = (index, selectedIndex, selectedAnswer) => {
    if (submitting || secondsRemaining === 0) return;
    setAnswers((prev) => {
      const copy = [...prev];
      copy[index] = {
        ...(copy[index] || {}),
        questionId: copy[index]?.questionId ?? session.questions[index]?.id ?? session.questions[index]?._id ?? null,
        questionText: session.questions[index]?.question || '',
        selectedIndex,
        selectedAnswer,
      };
      return copy;
    });
  };

  const goNext = () => {
    if (!session) return;
    setCurrentIndex((i) => Math.min(i + 1, (session.questions || []).length - 1));
  };
  const goPrev = () => {
    setCurrentIndex((i) => Math.max(0, i - 1));
  };

  const handleSubmit = useCallback(async () => {
    if (!session) return;
    if (submitting) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/interviews/${sessionId}/submit`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userAnswers: answers }),
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || `Submit failed (${res.status})`);
      }
      navigate(`/results/${sessionId}`);
    } catch (err) {
      console.error('Submit error', err);
      setSubmitError(err.message || 'Failed to submit interview');
      setSubmitting(false);
    }
  }, [answers, navigate, session, sessionId, token, submitting]);

  if (loading) return <InterviewSkeleton />;

  if (error) {
    return (
      <div className="min-h-screen bg-[#070614] px-4 py-10 text-white sm:px-6">
        <div role="alert" className="mx-auto max-w-2xl rounded-3xl border border-rose-400/20 bg-rose-500/[.06] p-6 sm:p-8">
          <h2 className="text-2xl font-semibold tracking-tight text-white">Unable to load interview</h2>
          <p className="mt-3 text-sm leading-6 text-rose-100">{error}</p>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)}
            className="mt-5 rounded-xl border border-rose-300/20 px-4 py-2.5 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300">
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#070614] px-4 py-10 text-white sm:px-6">
        <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/[.035] p-6 sm:p-8">
          <h2 className="text-2xl font-semibold tracking-tight text-white">Session not found</h2>
          <p className="mt-3 text-sm leading-6 text-slate-400">The requested interview session could not be loaded.</p>
          <button type="button" onClick={() => navigate('/dashboard')}
            className="btn-primary mt-5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  const total = (session.questions || []).length;
  const question = session.questions[currentIndex] || {};
  const selectedAnswer = answers[currentIndex] || {};
  const progressPercent = total > 0 ? Math.round(((currentIndex + 1) / total) * 100) : 0;
  const answeredCount = answers.filter((item) => typeof item.selectedIndex === 'number').length;
  const answeredPercent = total > 0 ? Math.round((answeredCount / total) * 100) : 0;
  const sparkData = (history || []).map((s) => ({ date: new Date(s.createdAt).toLocaleDateString(), score: s.evaluationResult?.overallScore ?? null })).filter((p) => p.score !== null).slice(0, 12).reverse();

  return (
    <motion.div
      className="min-h-screen bg-[#070614] bg-grid px-4 py-6 text-white sm:px-6 sm:py-8"
      initial="hidden"
      animate="visible"
      exit="exit"
      variants={pageVariants}
    >
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-6">
        <motion.div variants={cardVariants} className="rounded-3xl border border-white/10 bg-white/[.035] p-5 sm:p-7 lg:col-span-2">
        {submitError && (
          <div role="alert" className="mb-5 rounded-2xl border border-rose-400/20 bg-rose-500/[.07] px-4 py-3 text-sm text-rose-100">
            <p>{submitError}</p>
            <p className="mt-1 text-xs text-rose-200/70">Your answers are still here. You can retry submitting.</p>
          </div>
        )}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300">Timed MCQ test</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">{session.jobTitle || 'Role-based assessment'}</h1>
            <p className="mt-2 text-sm text-slate-400">Question <span className="font-medium text-slate-200">{currentIndex + 1}</span> of <span className="font-medium text-slate-200">{total}</span> — choose the best answer.</p>
          </div>
          <div className="flex items-center gap-3 sm:flex-col sm:items-end">
            <div className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200">{progressPercent}% complete</div>
            <div role="timer" aria-label={`${formatTime(secondsRemaining)} remaining`} aria-live="off" className="rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2 text-sm font-semibold text-white">{formatTime(secondsRemaining)}</div>
            <div className="hidden w-40 sm:block">
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div style={{ width: `${Math.max(0, Math.min(100, Math.round((secondsRemaining / (session.timerSeconds ?? 900)) * 100)))}%` }} className="h-full bg-gradient-to-r from-indigo-400 to-cyan-400" />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-3xl border border-indigo-400/15 bg-indigo-500/[.06] p-5 sm:p-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <span className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-indigo-200">MCQ</span>
            <span className="text-xs text-slate-500">Question {currentIndex + 1}</span>
          </div>
          <h2 className="text-xl font-semibold leading-relaxed text-white sm:text-2xl">{question.question}</h2>
          <p className="mt-4 text-sm text-slate-400">Choose the single best answer for this role-based question.</p>
        </div>

        <motion.div variants={cardVariants} className="mt-5 rounded-3xl border border-white/10 bg-[#0c0b20]/80 p-4 sm:p-6">
          <div className="space-y-4">
            {(question.choices || []).map((choice, index) => {
              const selected = selectedAnswer.selectedIndex === index;
              const isDisabled = submitting || secondsRemaining === 0;
              return (
                <button
                  key={choice}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => updateSelection(currentIndex, index, choice)}
                  aria-pressed={selected}
                  className={`w-full rounded-2xl border px-4 py-4 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${selected ? 'border-indigo-400/50 bg-indigo-500/15 text-white' : 'border-white/10 bg-white/[.025] text-slate-300 hover:border-indigo-400/30 hover:bg-indigo-500/[.06]'} ${isDisabled ? 'cursor-not-allowed opacity-60' : ''}`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm ${selected ? 'border-indigo-300 bg-indigo-500 text-white' : 'border-white/15 bg-white/[.04] text-slate-300'}`}>
                      {String.fromCharCode(65 + index)}
                    </span>
                    <span>{choice}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="rounded-xl border border-white/8 bg-white/[.03] px-4 py-3 text-sm text-slate-300" aria-live="polite">Answered {answeredCount} of {total} questions.</div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={goPrev} disabled={currentIndex === 0 || submitting || secondsRemaining === 0} className="rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/[.05] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                Previous
              </button>
              <button type="button" onClick={goNext} disabled={currentIndex === total - 1 || submitting || secondsRemaining === 0} className="rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/[.05] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                Next
              </button>
            </div>
          </div>

          <div className="mt-6 flex justify-between flex-col gap-3 sm:flex-row sm:items-center">
            <div className="text-sm leading-5 text-slate-500">Your answers are automatically submitted when the timer ends.</div>
            <button type="button" onClick={handleSubmit} disabled={submitting || (secondsRemaining === 0 && !submitError)} className="btn-primary rounded-xl px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
              {submitting ? 'Submitting...' : submitError ? 'Retry submission' : secondsRemaining === 0 ? 'Submitting...' : 'Submit Answers'}
            </button>
          </div>
        </motion.div>
        </motion.div>

        {/* Right column: charts and status */}
        <motion.aside variants={cardVariants} className="rounded-3xl border border-white/10 bg-white/[.035] p-5 sm:p-6">
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/8 bg-black/10 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-400">Answered</p>
                  <p className="text-lg font-semibold text-white">{answeredCount} / {total}</p>
                </div>
                <div className="relative h-24 w-24">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[{ name: 'Answered', value: answeredPercent }, { name: 'Remaining', value: 100 - answeredPercent }]}
                        innerRadius={32}
                        outerRadius={48}
                        startAngle={90}
                        endAngle={-270}
                        dataKey="value"
                      >
                        <Cell key="answered" fill="#0ea5e9" />
                        <Cell key="remaining" fill="#252342" />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-semibold text-white">{answeredPercent}%</div>
                </div>
              </div>
              <div className="mt-3 text-xs text-slate-500">Answered progress</div>
            </div>

            <div className="rounded-2xl border border-white/8 bg-black/10 p-4">
              <p className="text-xs text-slate-400">Recent performance</p>
              <p className="text-lg font-semibold text-white">Score trend</p>
              <div className="mt-3 h-36">
                {sparkData.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sparkData} margin={{ top: 6, right: 6, left: -10, bottom: 6 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#252342" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={{ background: '#100e27', border: '1px solid rgba(255,255,255,.1)', borderRadius: 12, color: '#fff' }} formatter={(v) => `${v} / 10`} />
                      <Bar dataKey="score" fill="#818cf8" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">No recent scores</div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/8 bg-black/10 p-4 text-sm text-slate-400">
              <div className="font-medium text-white">Tips</div>
              <ul className="mt-2 space-y-1">
                <li>Read each question carefully before selecting.</li>
                <li>Use the timer bar to pace yourself.</li>
                <li>Unanswered questions will be auto-submitted when time expires.</li>
              </ul>
            </div>
          </div>
        </motion.aside>
      </div>
    </motion.div>
  );
}
