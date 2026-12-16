import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useNavigate } from 'react-router-dom';

const levels    = ['Fresher', 'Junior', 'Mid-level', 'Senior', 'Lead'];
const DIFFICULTIES = [
  { id: 'easy',   label: 'Easy',   color: 'border-emerald-500 bg-emerald-500/15 text-emerald-300', desc: 'Fundamentals & concepts' },
  { id: 'medium', label: 'Medium', color: 'border-amber-500 bg-amber-500/15 text-amber-300',       desc: 'Real-world application' },
  { id: 'hard',   label: 'Hard',   color: 'border-red-500 bg-red-500/15 text-red-300',             desc: 'Advanced & tricky' },
];
const quickRoles = ['Frontend Engineer', 'Backend Engineer', 'Full Stack Developer', 'Data Scientist', 'DevOps Engineer', 'Product Manager'];

const MODES = [
  {
    id: 'mcq',
    icon: '⚡',
    label: 'MCQ Quiz',
    desc: '15 multiple-choice questions · 15 min timer · Instant auto-score',
    color: 'border-indigo-500 bg-indigo-500/15 text-indigo-300',
    pill: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25',
  },
  {
    id: 'ai-mock',
    icon: '🤖',
    label: 'AI Mock Interview',
    desc: '15 open-ended questions · Voice or text · AI-evaluated feedback',
    color: 'border-emerald-500 bg-emerald-500/15 text-emerald-300',
    pill: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  },
];

function StartInterviewModal({ isOpen, onClose }) {
  const { token }  = useAuth();
  const toast      = useToast();
  const navigate   = useNavigate();
  const [mode, setMode]                       = useState('mcq');
  const [jobTitle, setJobTitle]               = useState('');
  const [experienceLevel, setExperienceLevel] = useState('Mid-level');
  const [difficulty, setDifficulty]           = useState('medium');
  const [loading, setLoading]                 = useState(false);
  const [error, setError]                     = useState('');
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const previousFocus = document.activeElement;
    const focusableSelector = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = dialogRef.current?.querySelectorAll(focusableSelector);
    focusable?.[0]?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const currentFocusable = dialogRef.current.querySelectorAll(focusableSelector);
      const first = currentFocusable[0];
      const last = currentFocusable[currentFocusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!jobTitle.trim()) { setError('Please enter a job title.'); return; }
    if (!token)            { setError('Not authenticated. Please login again.'); return; }

    setLoading(true);
    try {
      const endpoint = mode === 'ai-mock' ? '/api/interviews/generate-ai-mock' : '/api/interviews/generate';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jobTitle: jobTitle.trim(), experienceLevel, difficulty }),
      });
      let data = null;
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) { data = await res.json(); }
      else { const text = await res.text(); try { data = text ? JSON.parse(text) : {}; } catch { throw new Error(`Server error (${res.status}): ${text.slice(0, 120)}`); } }
      if (res.status === 401) throw new Error('Session expired. Please login again.');
      if (!res.ok) throw new Error(data?.message || `Failed to generate (${res.status})`);
      const sessionId = data.sessionId || data.session?._id;
      if (!sessionId) throw new Error('No session ID returned');
      const path = mode === 'ai-mock' ? `/ai-interview/${sessionId}` : `/interview/${sessionId}`;
      toast.info('Session ready!', `Starting ${mode === 'ai-mock' ? 'AI Mock Interview' : 'MCQ Quiz'} for ${jobTitle}`);
      navigate(path);
      onClose?.();
    } catch (err) {
      setError(err.message || 'Unexpected error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            aria-hidden="true"
            className="absolute inset-0 bg-black/70 backdrop-blur-md" onClick={onClose} />

          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="start-interview-title"
            className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/10 p-5 shadow-2xl shadow-black/60 sm:p-7"
            style={{ background: 'rgba(15,13,38,0.98)', backdropFilter: 'blur(24px)' }}
          >
            {/* Header */}
            <div className="flex items-start justify-between mb-6">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white text-xs font-bold">AI</div>
                  <span className="text-indigo-400 text-xs font-semibold uppercase tracking-widest">New Session</span>
                </div>
                <h3 id="start-interview-title" className="text-xl font-bold text-white">Start Interview</h3>
                <p className="text-slate-400 text-sm mt-1">Choose your interview mode below</p>
              </div>
              <button type="button" aria-label="Close interview setup" onClick={onClose} className="h-8 w-8 rounded-xl flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/10 transition-all text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">✕</button>
            </div>

            {/* Mode selector */}
            <div role="group" aria-label="Interview mode" className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MODES.map((m) => (
                <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}
                  className={`rounded-2xl border-2 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${mode === m.id ? m.color : 'border-white/8 hover:border-white/15'}`}>
                  <div aria-hidden="true" className="mb-2 text-2xl">{m.icon}</div>
                  <p className="text-sm font-semibold text-white">{m.label}</p>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{m.desc}</p>
                  {mode === m.id && (
                    <span className={`mt-2 inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${m.pill}`}>Selected</span>
                  )}
                </button>
              ))}
            </div>

            {error && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                role="alert"
                className="mb-5 rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">
                {error}
              </motion.div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Job title */}
              <div>
                <label htmlFor="interview-job-title" className="block text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">Job Title</label>
                <input id="interview-job-title" required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. React Frontend Engineer"
                  className="w-full rounded-2xl border border-white/10 px-4 py-3 text-white placeholder-slate-500 text-sm outline-none transition-all focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20"
                  style={{ background: 'rgba(255,255,255,0.06)' }} />
                <div className="mt-3 flex flex-wrap gap-2">
                  {quickRoles.map((r) => (
                    <button key={r} type="button" aria-pressed={jobTitle === r} onClick={() => setJobTitle(r)}
                      className={`rounded-full border px-3 py-1 text-xs transition-all ${jobTitle === r ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300' : 'border-white/10 text-slate-500 hover:border-indigo-500/40 hover:text-slate-300'}`}>
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Experience level */}
              <div>
                <fieldset>
                  <legend className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">Experience level</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {levels.map((lvl) => (
                    <button key={lvl} type="button" aria-pressed={experienceLevel === lvl} onClick={() => setExperienceLevel(lvl)}
                      className={`rounded-2xl border py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${experienceLevel === lvl ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300' : 'border-white/10 text-slate-400 hover:border-white/20 hover:text-white'}`}>
                      {lvl}
                    </button>
                  ))}
                  </div>
                </fieldset>
              </div>

              {/* Difficulty */}
              <fieldset>
                <legend className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">Difficulty</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {DIFFICULTIES.map((d) => (
                    <button key={d.id} type="button" aria-pressed={difficulty === d.id} onClick={() => setDifficulty(d.id)}
                      className={`rounded-2xl border-2 px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${difficulty === d.id ? d.color : 'border-white/10 text-slate-400 hover:border-white/20 hover:text-white'}`}>
                      <p className="font-semibold">{d.label}</p>
                      <p className="text-xs opacity-70 mt-0.5">{d.desc}</p>
                    </button>
                  ))}
                </div>
              </fieldset>

              {/* Info strip */}
              <div className="flex items-center gap-4 rounded-2xl border border-white/6 px-4 py-3" style={{ background: 'rgba(99,102,241,0.06)' }}>
                {(mode === 'mcq'
                  ? ['15 questions', '15 min', 'Auto-scored']
                  : ['15 questions', '30 min', 'AI-evaluated']
                ).map((t, i, arr) => (
                  <div key={t} className={`flex-1 text-center ${i < arr.length - 1 ? 'border-r border-white/8' : ''}`}>
                    <p className="text-white font-semibold text-sm">{t.split(' ')[0]}</p>
                    <p className="text-slate-500 text-xs">{t.split(' ').slice(1).join(' ')}</p>
                  </div>
                ))}
              </div>

              {/* Buttons */}
              <div className="flex items-center gap-3 pt-1">
                <button type="button" onClick={onClose} className="flex-1 rounded-2xl border border-white/10 py-3 text-sm font-medium text-slate-400 hover:text-white hover:border-white/20 transition-all">Cancel</button>
                <motion.button type="submit" disabled={loading} aria-busy={loading} whileTap={{ scale: 0.98 }}
                  className="flex-[2] btn-primary rounded-2xl py-3 text-sm font-semibold text-white disabled:opacity-60">
                  {loading
                    ? <span className="flex items-center justify-center gap-2"><span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />Generating...</span>
                    : mode === 'ai-mock' ? '🤖 Start AI Mock Interview' : '⚡ Start MCQ Quiz'}
                </motion.button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export default StartInterviewModal;

