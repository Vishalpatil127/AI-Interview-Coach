import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import AIInterviewerAvatar from '../components/AIInterviewerAvatar.jsx';
import { InterviewSkeleton } from '../components/Skeleton.jsx';
import useSpeechToText from '../hooks/useSpeechToText.js';
import ConfirmationDialog from '../components/ConfirmationDialog.jsx';

function formatTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

async function responseError(response) {
  const body = await response.text();
  try {
    const parsed = JSON.parse(body);
    return parsed.message || body || `Request failed (${response.status})`;
  } catch {
    return body || `Request failed (${response.status})`;
  }
}

function IconButton({ children, onClick, disabled, label, active = false }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-11 w-11 items-center justify-center rounded-xl border text-lg transition ${
        active
          ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200'
          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
      } disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {children}
    </button>
  );
}

function ProgressBar({ value }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-white/10">
      <motion.div
        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400"
        animate={{ width: `${value}%` }}
        transition={{ duration: 0.4 }}
      />
    </div>
  );
}

export default function AIMockInterviewPage() {
  const { sessionId } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const {
    isListening,
    transcript,
    startListening,
    stopListening,
    resetTranscript,
    hasSupport: speechRecognitionSupported,
    speechError,
  } = useSpeechToText({ lang: 'en-US' });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerMap, setAnswerMap] = useState({});
  const answerMapRef = useRef({});
  const [draftAnswer, setDraftAnswer] = useState('');
  const [inputMode, setInputMode] = useState(speechRecognitionSupported ? 'voice' : 'text');
  const [secondsLeft, setSecondsLeft] = useState(1800);
  const [interviewStarted, setInterviewStarted] = useState(false);
  const [interviewerStatus, setInterviewerStatus] = useState('ready');
  const [speechSupported, setSpeechSupported] = useState(false);
  const [turnProcessing, setTurnProcessing] = useState(false);
  const [turnError, setTurnError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [autoSubmitPending, setAutoSubmitPending] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const voiceBaseRef = useRef('');
  const submitLockRef = useRef(false);
  const finishInterviewRef = useRef(() => {});
  const currentQuestion = questions[currentIndex];
  const isSpeaking = interviewerStatus === 'speaking';
  const avatarStatus = isListening ? 'listening'
    : turnProcessing ? 'thinking'
      : completed ? 'complete'
        : interviewerStatus;
  const mainQuestions = questions.filter((question) => !question.isFollowUp);
  const answeredCount = questions.filter((question) =>
    !question.isFollowUp && (answerMap[String(question.id)] || '').trim()).length;
  const questionNumber = questions.slice(0, currentIndex + 1).filter((question) => !question.isFollowUp).length;
  const progress = mainQuestions.length ? Math.round((answeredCount / mainQuestions.length) * 100) : 0;
  const timerColor = secondsLeft < 300 ? 'text-rose-300' : secondsLeft < 600 ? 'text-amber-300' : 'text-emerald-300';
  const wordCount = draftAnswer.trim() ? draftAnswer.trim().split(/\s+/).length : 0;

  const persistAnswer = useCallback((questionId, answerText) => {
    const next = { ...answerMapRef.current, [String(questionId)]: answerText };
    answerMapRef.current = next;
    setAnswerMap(next);
  }, []);

  const speakText = useCallback((text) => {
    if (!speechSupported || !text?.trim()) {
      setInterviewerStatus('ready');
      return false;
    }

    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const preferredVoice = synth.getVoices().find((voice) => /en-US|en-GB/i.test(voice.lang));
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = 0.96;
    utterance.pitch = 1;
    utterance.onstart = () => setInterviewerStatus('speaking');
    utterance.onend = () => setInterviewerStatus((status) => status === 'speaking' ? 'ready' : status);
    utterance.onerror = (event) => {
      if (event.error !== 'canceled' && event.error !== 'interrupted') {
        setTurnError('Question audio could not be played. You can still read it and continue.');
      }
      setInterviewerStatus('ready');
    };
    setInterviewerStatus('speaking');
    synth.speak(utterance);
    return true;
  }, [speechSupported]);

  useEffect(() => {
    setSpeechSupported(typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window);
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const response = await fetch(`/api/interviews/${sessionId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error(await responseError(response));
        const payload = await response.json();
        if (!active) return;
        const loadedSession = payload.session || payload;
        const loadedQuestions = loadedSession.questions || [];
        const loadedAnswers = Object.fromEntries((loadedSession.userAnswers || []).map((answer) => [
          String(answer.questionId),
          answer.answerText || '',
        ]));
        answerMapRef.current = loadedAnswers;
        setAnswerMap(loadedAnswers);
        setQuestions(loadedQuestions);
        setSession(loadedSession);
        setSecondsLeft(loadedSession.timerSeconds ?? 1800);
        const firstUnanswered = loadedQuestions.findIndex((question) => !(loadedAnswers[String(question.id)] || '').trim());
        if (firstUnanswered >= 0) setCurrentIndex(firstUnanswered);
        else if (loadedQuestions.length > 0) {
          setCompleted(true);
          setInterviewStarted(true);
        }
      } catch (loadError) {
        if (active) {
          setError(loadError.message);
          toast.error('Failed to load interview', loadError.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadSession();
    return () => { active = false; };
  }, [sessionId, token, toast]);

  useEffect(() => {
    if (!currentQuestion) return;
    const savedAnswer = answerMapRef.current[String(currentQuestion.id)] || '';
    setDraftAnswer(savedAnswer);
    voiceBaseRef.current = savedAnswer;
    resetTranscript();
  }, [currentQuestion?.id, resetTranscript]);

  useEffect(() => {
    if (!transcript || !currentQuestion) return;
    const combined = [voiceBaseRef.current.trim(), transcript.trim()].filter(Boolean).join(' ');
    setDraftAnswer(combined);
    persistAnswer(currentQuestion.id, combined);
  }, [transcript, currentQuestion, persistAnswer]);

  useEffect(() => {
    if (!session || !interviewStarted || completed) return undefined;
    const interval = setInterval(() => {
      setSecondsLeft((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [session, interviewStarted, completed]);

  const finishInterview = useCallback(async () => {
    if (!session || submitLockRef.current) return;
    if (turnProcessing) {
      setAutoSubmitPending(true);
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    setTurnError('');
    if (isListening && currentQuestion) {
      const finalTranscript = [voiceBaseRef.current.trim(), transcript.trim()].filter(Boolean).join(' ');
      persistAnswer(currentQuestion.id, finalTranscript);
    }
    if (isListening) stopListening();
    if (speechSupported) window.speechSynthesis.cancel();
    setInterviewerStatus('thinking');
    try {
      const userAnswers = questions.map((question) => ({
        questionId: question.id,
        answerText: answerMapRef.current[String(question.id)] || '',
      }));
      const response = await fetch(`/api/interviews/${sessionId}/submit-ai-mock`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ userAnswers }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      toast.success('Interview submitted', 'Your answers are being evaluated.');
      navigate(`/results/${sessionId}`);
    } catch (submitError) {
      toast.error('Could not submit interview', submitError.message);
      setTurnError(submitError.message);
      setSubmitting(false);
      submitLockRef.current = false;
      setInterviewerStatus('ready');
    }
  }, [currentQuestion, isListening, navigate, persistAnswer, questions, session, sessionId, speechSupported, stopListening, toast, token, transcript, turnProcessing]);

  finishInterviewRef.current = finishInterview;

  useEffect(() => {
    if (secondsLeft === 0 && interviewStarted && !turnProcessing && !submitting) {
      void finishInterviewRef.current();
    }
  }, [secondsLeft, interviewStarted, submitting, turnProcessing]);

  useEffect(() => {
    if (autoSubmitPending && !turnProcessing) {
      setAutoSubmitPending(false);
      void finishInterviewRef.current();
    }
  }, [autoSubmitPending, turnProcessing]);

  const startInterview = () => {
    setInterviewStarted(true);
    if (speechSupported && currentQuestion) {
      speakText(`Hello, welcome to your ${session?.jobTitle} interview. I'm your AI interviewer. I'll ask one question at a time. ${currentQuestion.question}`);
    }
  };

  const toggleMicrophone = () => {
    if (isListening) {
      const combined = [voiceBaseRef.current.trim(), transcript.trim()].filter(Boolean).join(' ');
      stopListening();
      setDraftAnswer(combined);
      if (currentQuestion) persistAnswer(currentQuestion.id, combined);
      return;
    }
    if (!speechRecognitionSupported || isSpeaking || turnProcessing || submitting) return;
    voiceBaseRef.current = draftAnswer;
    resetTranscript();
    setInputMode('voice');
    startListening();
  };

  const submitCurrentAnswer = async (answerText = draftAnswer) => {
    if (!currentQuestion || turnProcessing || submitting || isSpeaking) return;
    if (isListening) stopListening();
    const answer = answerText.trim();
    persistAnswer(currentQuestion.id, answer);
    setDraftAnswer(answer);
    setTurnError('');
    setTurnProcessing(true);
    setInterviewerStatus('thinking');

    try {
      const response = await fetch(`/api/interviews/${sessionId}/turn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ questionId: currentQuestion.id, answerText: answer }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const turn = await response.json();
      const nextQuestions = [...questions];
      if (turn.followUp && !nextQuestions.some((question) => String(question.id) === String(turn.followUp.id))) {
        nextQuestions.splice(currentIndex + 1, 0, turn.followUp);
      }
      resetTranscript();
      voiceBaseRef.current = '';
      setQuestions(nextQuestions);
      const nextIndex = currentIndex + 1;
      if (nextIndex < nextQuestions.length) {
        const nextQuestion = nextQuestions[nextIndex];
        setCurrentIndex(nextIndex);
        setDraftAnswer(answerMapRef.current[String(nextQuestion.id)] || '');
        speakText(`${turn.interviewerResponse} ${nextQuestion.question}`);
      } else {
        setCompleted(true);
        setInterviewerStatus('complete');
        speakText(`${turn.interviewerResponse} That concludes the interview. You can submit now to receive your evaluation.`);
      }
    } catch (turnErrorValue) {
      setTurnError(turnErrorValue.message);
      setInterviewerStatus('ready');
      toast.error('Interviewer could not continue', turnErrorValue.message);
    } finally {
      setTurnProcessing(false);
      if (secondsLeft === 0) setAutoSubmitPending(true);
    }
  };

  const skipCurrentQuestion = () => submitCurrentAnswer('');

  if (loading) return <InterviewSkeleton />;

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080817] px-5 text-white">
        <div className="max-w-md rounded-3xl border border-rose-400/20 bg-rose-500/5 p-8 text-center">
          <p className="text-xl font-semibold">Unable to load interview</p>
          <p className="mt-3 text-sm text-slate-400">{error}</p>
          <button onClick={() => navigate('/dashboard')} className="mt-6 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold">Back to dashboard</button>
        </div>
      </div>
    );
  }

  const timerPercent = session?.timerSeconds ? Math.round((secondsLeft / session.timerSeconds) * 100) : 0;
  const spokenAnswerText = draftAnswer;
  const answerCanSubmit = Boolean(spokenAnswerText.trim()) && !turnProcessing && !submitting && !isSpeaking;

  return (
    <div className="min-h-screen bg-[#080817] text-white">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-indigo-600/10 blur-[100px]" />
        <div className="absolute -bottom-48 -right-32 h-[30rem] w-[30rem] rounded-full bg-cyan-500/8 blur-[120px]" />
      </div>

      <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#080817]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold">AI</div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">AI Mock Interview</p>
              <p className="truncate text-xs text-indigo-300">{session?.jobTitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className={`font-mono text-sm font-semibold ${timerColor}`} aria-label="Time remaining">
              {formatTime(secondsLeft)}
            </div>
            <button
              type="button"
              onClick={() => setConfirmEnd(true)}
              disabled={!interviewStarted || submitting}
              className="rounded-xl border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-rose-400/30 hover:text-rose-200 disabled:opacity-40 sm:px-4"
            >
              End interview
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6 lg:py-8">
        <section className="order-last min-w-0 space-y-5 lg:order-first">
          <div className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-4 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-500">Interview progress</p>
                <p className="mt-1 text-sm text-slate-300">
                  {completed ? 'All questions completed' : currentQuestion?.isFollowUp
                    ? `Follow-up to question ${currentQuestion.parentQuestionId}`
                    : `Question ${questionNumber} of ${mainQuestions.length}`}
                </p>
              </div>
              <p className="shrink-0 text-xs text-slate-400">{answeredCount}/{mainQuestions.length} answered</p>
            </div>
            <div className="mt-3"><ProgressBar value={progress} /></div>
          </div>

          <AnimatePresence mode="wait">
            {!interviewStarted ? (
              <motion.div
                key="welcome"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-3xl border border-indigo-300/10 bg-gradient-to-br from-indigo-500/[0.11] via-white/[0.035] to-cyan-500/[0.06] p-6 text-center sm:p-10"
              >
                <AIInterviewerAvatar status="ready" />
                <h1 className="mt-6 text-2xl font-semibold">Your interview is ready</h1>
                <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-400">
                  You’ll be asked personalized questions for <span className="text-slate-200">{session?.jobTitle}</span>.
                  Answer by voice or text; the interviewer may ask a relevant follow-up.
                </p>
                {!speechSupported && (
                  <p className="mx-auto mt-4 max-w-lg rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-xs text-amber-200/80">
                    Spoken questions are not supported in this browser. Questions remain visible and you can continue by text.
                  </p>
                )}
                <button
                  type="button"
                  onClick={startInterview}
                  disabled={!currentQuestion}
                  className="mt-7 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-7 py-3.5 text-sm font-semibold shadow-lg shadow-indigo-950/40 transition hover:brightness-110 disabled:opacity-50"
                >
                  Start interview
                </button>
              </motion.div>
            ) : completed ? (
              <motion.div
                key="complete"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-3xl border border-emerald-400/15 bg-emerald-400/[0.04] p-7 text-center sm:p-10"
              >
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-400/10 text-2xl text-emerald-300">✓</div>
                <h1 className="mt-5 text-2xl font-semibold">Interview complete</h1>
                <p className="mt-2 text-sm text-slate-400">Your responses are ready to be evaluated.</p>
                <button
                  type="button"
                  onClick={() => void finishInterview()}
                  disabled={submitting}
                  className="mt-7 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-7 py-3.5 text-sm font-semibold disabled:opacity-50"
                >
                  {submitting ? 'Submitting interview…' : 'Submit and view report'}
                </button>
              </motion.div>
            ) : (
              <motion.div
                key={String(currentQuestion?.id)}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="rounded-3xl border border-white/[0.08] bg-gradient-to-br from-indigo-500/[0.09] to-white/[0.025] p-5 sm:p-8"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {currentQuestion?.category && (
                    <span className="rounded-full border border-indigo-300/20 bg-indigo-400/10 px-3 py-1 text-[11px] font-medium text-indigo-200">{currentQuestion.category}</span>
                  )}
                  {currentQuestion?.topic && (
                    <span className="rounded-full border border-white/10 px-3 py-1 text-[11px] text-slate-300">{currentQuestion.topic}</span>
                  )}
                  {currentQuestion?.difficulty && (
                    <span className="rounded-full border border-white/10 px-3 py-1 text-[11px] capitalize text-slate-400">{currentQuestion.difficulty}</span>
                  )}
                </div>
                <p className="mt-5 text-xl font-medium leading-relaxed text-white sm:text-2xl" aria-live="polite">
                  {currentQuestion?.question}
                </p>
                {currentQuestion?.relatedSkill && (
                  <p className="mt-4 text-xs text-slate-500">Related to your experience with <span className="text-slate-300">{currentQuestion.relatedSkill}</span></p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {interviewStarted && !completed && (
            <section className="space-y-4 rounded-3xl border border-white/[0.08] bg-white/[0.025] p-4 sm:p-6" aria-label="Answer question">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInputMode('voice')}
                    disabled={!speechRecognitionSupported || turnProcessing || isSpeaking}
                    className={`rounded-xl px-3 py-2 text-xs font-medium transition ${
                      inputMode === 'voice' ? 'bg-indigo-500/20 text-indigo-200' : 'text-slate-400 hover:bg-white/5'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    Use microphone
                  </button>
                  <button
                    type="button"
                    onClick={() => { if (isListening) stopListening(); setInputMode('text'); }}
                    disabled={turnProcessing || isSpeaking}
                    className={`rounded-xl px-3 py-2 text-xs font-medium transition ${
                      inputMode === 'text' ? 'bg-indigo-500/20 text-indigo-200' : 'text-slate-400 hover:bg-white/5'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    Type answer
                  </button>
                </div>
                <span className="text-xs text-slate-500">{wordCount} words</span>
              </div>

              {inputMode === 'voice' && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-black/10 p-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={toggleMicrophone}
                      disabled={!speechRecognitionSupported || turnProcessing || submitting || isSpeaking}
                      aria-label={isListening ? 'Stop recording' : 'Start recording'}
                      className={`flex h-12 w-12 items-center justify-center rounded-2xl text-lg transition disabled:cursor-not-allowed disabled:opacity-40 ${
                        isListening ? 'bg-rose-500 text-white shadow-lg shadow-rose-950/40' : 'bg-indigo-500 text-white hover:bg-indigo-400'
                      }`}
                    >
                      {isListening ? '■' : '●'}
                    </button>
                    <div>
                      <p className="text-sm font-medium">{isListening ? 'Recording your answer' : 'Voice answer'}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{isListening ? 'Select stop when you have finished speaking.' : 'Allow microphone access when prompted.'}</p>
                    </div>
                  </div>
                  <div className="flex h-8 items-center gap-1" aria-hidden="true">
                    {[8, 15, 21, 12, 25, 16, 10].map((height, index) => (
                      <motion.span
                        key={index}
                        className={`w-1 rounded-full ${isListening ? 'bg-rose-300' : 'bg-indigo-300/50'}`}
                        animate={isListening ? { height: [5, height, 7] } : { height: 4 }}
                        transition={{ duration: 0.6, repeat: isListening ? Infinity : 0, delay: index * 0.08 }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {speechError && inputMode === 'voice' && (
                <p role="alert" className="rounded-xl border border-rose-400/15 bg-rose-400/5 px-4 py-3 text-xs leading-5 text-rose-200">{speechError}</p>
              )}

              <textarea
                value={draftAnswer}
                onChange={(event) => {
                  setDraftAnswer(event.target.value);
                  if (currentQuestion) persistAnswer(currentQuestion.id, event.target.value);
                }}
                disabled={turnProcessing || submitting || isSpeaking || isListening}
                rows={5}
                maxLength={5000}
                placeholder={inputMode === 'voice'
                  ? 'Your spoken answer will appear here. You can also type instead.'
                  : 'Share your answer with examples and reasoning…'}
                className="w-full resize-y rounded-2xl border border-white/10 bg-[#0b0a1c] px-4 py-4 text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-indigo-400/50 disabled:opacity-60"
              />

              {turnError && (
                <p role="alert" className="rounded-xl border border-rose-400/15 bg-rose-400/5 px-4 py-3 text-xs leading-5 text-rose-200">{turnError}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  {isSpeaking ? 'Wait until the interviewer finishes speaking before answering.' : turnProcessing ? 'The interviewer is considering your response…' : 'One question at a time. Your answer is saved as you go.'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={skipCurrentQuestion}
                    disabled={turnProcessing || submitting || isSpeaking}
                    className="rounded-xl border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-300 hover:bg-white/5 disabled:opacity-40"
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitCurrentAnswer()}
                    disabled={!answerCanSubmit}
                    className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-950/30 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {turnProcessing ? 'Thinking…' : turnError ? 'Retry answer' : 'Submit answer'}
                  </button>
                </div>
              </div>
            </section>
          )}
        </section>

        <aside className="order-first space-y-5 lg:order-last">
          <div className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-5 sm:p-6">
            <AIInterviewerAvatar status={avatarStatus} />
            <div className="mt-5 flex items-center justify-center gap-2">
              <IconButton
                label="Replay interviewer speech"
                disabled={!speechSupported || !interviewStarted || !currentQuestion || turnProcessing || submitting || isListening}
                onClick={() => speakText(currentQuestion?.question)}
              >
                ↻
              </IconButton>
              <IconButton
                label={isSpeaking ? 'Pause interviewer speech' : 'Resume interviewer speech'}
                active={interviewerStatus === 'paused'}
                disabled={!speechSupported || !isSpeaking && interviewerStatus !== 'paused'}
                onClick={() => {
                  if (interviewerStatus === 'paused') {
                    window.speechSynthesis.resume();
                    setInterviewerStatus('speaking');
                  } else {
                    window.speechSynthesis.pause();
                    setInterviewerStatus('paused');
                  }
                }}
              >
                {interviewerStatus === 'paused' ? '▶' : 'Ⅱ'}
              </IconButton>
            </div>
            {!speechSupported && interviewStarted && (
              <p className="mt-3 text-center text-xs text-slate-500">Speech playback is unavailable; read each question on screen.</p>
            )}
          </div>

          <div className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-5">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-slate-500">Time remaining</p>
                <p className={`mt-2 font-mono text-3xl font-semibold ${timerColor}`}>{formatTime(secondsLeft)}</p>
              </div>
              <span className="pb-1 text-xs text-slate-500">{timerPercent}%</span>
            </div>
            <div className="mt-4"><ProgressBar value={timerPercent} /></div>
            {secondsLeft < 300 && secondsLeft > 0 && <p className="mt-3 text-xs text-amber-200">Less than five minutes remaining.</p>}
          </div>

          <div className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-5">
            <div className="flex justify-between text-sm">
              <span className="font-medium text-slate-200">Question progress</span>
              <span className="text-slate-400">{answeredCount} / {mainQuestions.length}</span>
            </div>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {mainQuestions.map((question, index) => {
                const isCurrent = currentQuestion && String(question.id) === String(currentQuestion.id);
                const isAnswered = Boolean((answerMap[String(question.id)] || '').trim());
                return (
                  <div
                    key={String(question.id)}
                    aria-label={`Question ${index + 1}${isAnswered ? ', answered' : ''}`}
                    className={`flex h-9 items-center justify-center rounded-xl border text-xs ${
                      isCurrent ? 'border-indigo-300/40 bg-indigo-400/15 text-indigo-100'
                        : isAnswered ? 'border-emerald-300/20 bg-emerald-400/10 text-emerald-200'
                          : 'border-white/[0.07] text-slate-500'
                    }`}
                  >
                    {isAnswered ? '✓' : index + 1}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-5">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">Interview tips</p>
            <ul className="mt-3 space-y-2.5 text-xs leading-5 text-slate-400">
              <li>Give a clear example when describing your project work.</li>
              <li>Explain the reasoning behind technical decisions.</li>
              <li>You can switch to text at any time if the microphone is unavailable.</li>
            </ul>
          </div>
        </aside>
      </main>
      <ConfirmationDialog
        isOpen={confirmEnd}
        title="End interview now?"
        description="Your answers so far will be submitted for evaluation, even if some questions are unanswered."
        confirmLabel="End and submit"
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => {
          setConfirmEnd(false);
          void finishInterview();
        }}
        danger
      />
    </div>
  );
}
