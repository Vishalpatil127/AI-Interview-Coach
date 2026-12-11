/**
 * interviewEvaluationService.js
 *
 * Reusable evaluation engine for open-ended interview answers.
 * MCQ scoring is handled separately in submitInterviewSession (server-side
 * correctAnswer comparison) and is not part of this service.
 *
 * Scoring rubric — each dimension is 0–10, final score is a weighted average:
 *
 *   Dimension                 Weight
 *   ─────────────────────── ────────
 *   Technical correctness      30 %
 *   Relevance to question      20 %
 *   Completeness               15 %
 *   Problem-solving approach   15 %
 *   Communication clarity      10 %
 *   Practical examples         10 %
 *
 * evaluationSource field:
 *   'gemini'   — real AI evaluation
 *   'fallback' — local heuristic (Gemini unavailable / failed)
 *   'empty'    — answer was blank or trivially short
 */

import { generateJSON, isGeminiConfigured } from './geminiClient.js';

/* ── Constants ────────────────────────────────────────────────────────────── */

const MIN_ANSWER_LENGTH   = 15;   // characters — below this we treat as empty
const SCORE_MIN           = 1;
const SCORE_MAX           = 10;
const RUBRIC_WEIGHTS = {
  technicalCorrectness:   0.30,
  relevance:              0.20,
  completeness:           0.15,
  problemSolvingApproach: 0.15,
  communicationClarity:   0.10,
  practicalExamples:      0.10,
};

/* ── Helpers ──────────────────────────────────────────────────────────────── */

/** Clamp a number to [SCORE_MIN, SCORE_MAX] and round to 1 decimal */
function clampScore(raw) {
  const n = typeof raw === 'number' ? raw : parseFloat(raw);
  if (Number.isNaN(n)) return SCORE_MIN;
  return Number(Math.min(SCORE_MAX, Math.max(SCORE_MIN, n)).toFixed(1));
}

/** Compute weighted average from rubric dimension scores */
function computeWeightedScore(dimensions) {
  let total = 0;
  for (const [key, weight] of Object.entries(RUBRIC_WEIGHTS)) {
    const dim = dimensions[key];
    total += clampScore(dim?.score ?? SCORE_MIN) * weight;
  }
  return clampScore(total);
}

/** Validate a single evaluation object returned by Gemini */
function validateEvaluation(ev) {
  if (!ev || typeof ev !== 'object') return false;
  if (typeof ev.score !== 'number') return false;
  if (!Array.isArray(ev.strengths)) return false;
  if (!Array.isArray(ev.improvements)) return false;
  if (typeof ev.idealAnswer !== 'string' || !ev.idealAnswer.trim()) return false;
  return true;
}

/** Build an empty-answer evaluation (score 1, no AI call) */
function emptyAnswerEvaluation(questionId) {
  return {
    questionId,
    score: SCORE_MIN,
    evaluationSource: 'empty',
    rubric: null,
    strengths: [],
    improvements: [
      'No answer was provided for this question.',
      'In a real interview, always attempt an answer — even a partial response demonstrates effort and thinking.',
    ],
    idealAnswer: 'Answer was not provided.',
  };
}

/** Heuristic fallback — used only when Gemini is unavailable / fails */
function heuristicEvaluation(questionId, answerText, question) {
  const wordCount = answerText.trim().split(/\s+/).filter(Boolean).length;

  // Basic heuristics — these are intentionally disclosed as estimates
  const hasExample      = /\b(for example|for instance|such as|e\.g\.|in my|i built|i worked|i used|at \w+)\b/i.test(answerText);
  const hasStar         = /\b(situation|task|action|result)\b/i.test(answerText);
  const isDetailed      = wordCount >= 60;
  const isMedium        = wordCount >= 30;

  let score = SCORE_MIN;
  if (isDetailed && hasExample) score = 6;
  else if (isDetailed)          score = 5;
  else if (isMedium && hasStar) score = 5;
  else if (isMedium)            score = 4;
  else if (wordCount >= 15)     score = 3;
  else                          score = 2;

  const strengths = [];
  const improvements = [];

  if (isDetailed) strengths.push('Provided a detailed response with sufficient depth.');
  if (hasExample) strengths.push('Included practical examples to support the answer.');
  if (hasStar)    strengths.push('Used a structured approach (STAR method) to frame the response.');
  if (!isDetailed)  improvements.push('Expand your answer — aim for at least 60 words to demonstrate depth.');
  if (!hasExample)  improvements.push('Include a concrete example (project, situation, or outcome) to make your answer more credible.');
  if (!hasStar)     improvements.push('Structure your response using STAR: Situation → Task → Action → Result.');

  return {
    questionId,
    score,
    evaluationSource: 'fallback',
    rubric: null,
    strengths: strengths.length ? strengths : ['Attempted the question.'],
    improvements: improvements.length ? improvements : ['Review the ideal answer structure below.'],
    idealAnswer: `A strong answer would directly address: "${question}". Use the STAR method — describe the Situation, your Task, the specific Action you took, and the measurable Result. Include a concrete example from your own experience.`,
  };
}

/* ── Core evaluation function ─────────────────────────────────────────────── */

/**
 * evaluateOpenEndedAnswer
 *
 * Evaluates a single open-ended answer using Gemini with a structured rubric.
 * Falls back to heuristic scoring (clearly disclosed) on failure.
 *
 * @param {object} opts
 * @param {string|number} opts.questionId
 * @param {string}        opts.question
 * @param {string}        opts.answerText
 * @param {string[]}      opts.expectedKeyPoints
 * @param {string}        opts.jobTitle
 * @param {string}        opts.experienceLevel
 *
 * @returns {object} evaluation — { questionId, score, evaluationSource, rubric, strengths, improvements, idealAnswer }
 */
export async function evaluateOpenEndedAnswer({ questionId, question, answerText, expectedKeyPoints = [], jobTitle = '', experienceLevel = '' }) {
  // Handle empty / trivially short answers without an AI call
  if (!answerText || answerText.trim().length < MIN_ANSWER_LENGTH) {
    return emptyAnswerEvaluation(questionId);
  }

  if (!isGeminiConfigured) {
    return heuristicEvaluation(questionId, answerText, question);
  }

  const keyPointsSection = expectedKeyPoints.length
    ? `\n\nExpected key points a strong answer should cover:\n${expectedKeyPoints.map((kp, i) => `${i + 1}. ${kp}`).join('\n')}`
    : '';

  const prompt = `You are a senior technical interviewer evaluating a candidate's response.

Role context: ${jobTitle || 'Software Engineer'} | Level: ${experienceLevel || 'Mid-level'}

QUESTION:
${question}${keyPointsSection}

CANDIDATE'S ANSWER:
${answerText.slice(0, 3000)}

Evaluate the answer across exactly these 6 dimensions. For each dimension, provide:
  - score: integer 1–10
  - feedback: one sentence explaining the score

Scoring guidance:
  1–3  = Poor / missing / irrelevant
  4–5  = Partial / some understanding shown
  6–7  = Good with minor gaps
  8–9  = Strong and thorough
  10   = Exceptional, could not be improved

Then provide:
  - overallScore: weighted average (do NOT simply average — use weights: technicalCorrectness 30%, relevance 20%, completeness 15%, problemSolvingApproach 15%, communicationClarity 10%, practicalExamples 10%)
  - strengths: array of 1–3 specific things the candidate did well
  - improvements: array of 1–3 specific, actionable suggestions
  - idealAnswer: a model answer of 150–250 words using the STAR method

Important rules:
  - Score 1 for empty or completely irrelevant answers
  - Score 2–3 for very short answers lacking substance (under 20 words)
  - Do NOT inflate scores — be honest and calibrated
  - Base scores on content quality, NOT answer length alone
  - Return ONLY valid JSON matching the schema`;

  const responseSchema = {
    type: 'object',
    properties: {
      rubric: {
        type: 'object',
        properties: {
          technicalCorrectness:   { type: 'object', properties: { score: { type: 'number' }, feedback: { type: 'string' } }, required: ['score', 'feedback'] },
          relevance:              { type: 'object', properties: { score: { type: 'number' }, feedback: { type: 'string' } }, required: ['score', 'feedback'] },
          completeness:           { type: 'object', properties: { score: { type: 'number' }, feedback: { type: 'string' } }, required: ['score', 'feedback'] },
          problemSolvingApproach: { type: 'object', properties: { score: { type: 'number' }, feedback: { type: 'string' } }, required: ['score', 'feedback'] },
          communicationClarity:   { type: 'object', properties: { score: { type: 'number' }, feedback: { type: 'string' } }, required: ['score', 'feedback'] },
          practicalExamples:      { type: 'object', properties: { score: { type: 'number' }, feedback: { type: 'string' } }, required: ['score', 'feedback'] },
        },
        required: ['technicalCorrectness', 'relevance', 'completeness', 'problemSolvingApproach', 'communicationClarity', 'practicalExamples'],
      },
      overallScore:  { type: 'number' },
      strengths:     { type: 'array', items: { type: 'string' } },
      improvements:  { type: 'array', items: { type: 'string' } },
      idealAnswer:   { type: 'string' },
    },
    required: ['rubric', 'overallScore', 'strengths', 'improvements', 'idealAnswer'],
  };

  try {
    const result = await generateJSON({
      prompt,
      responseSchema,
      context: `Open-ended eval Q${questionId}`,
      validate: (d) =>
        d &&
        typeof d.overallScore === 'number' &&
        d.rubric &&
        typeof d.rubric.technicalCorrectness?.score === 'number' &&
        Array.isArray(d.strengths) &&
        Array.isArray(d.improvements) &&
        typeof d.idealAnswer === 'string',
    });

    // Re-compute weighted score server-side — never trust the AI's math blindly
    const serverScore = computeWeightedScore(result.rubric);

    // Clamp all rubric dimension scores
    const clampedRubric = {};
    for (const dim of Object.keys(RUBRIC_WEIGHTS)) {
      clampedRubric[dim] = {
        score:    clampScore(result.rubric[dim]?.score),
        feedback: result.rubric[dim]?.feedback || '',
      };
    }

    return {
      questionId,
      score:            serverScore,
      evaluationSource: 'gemini',
      rubric:           clampedRubric,
      strengths:        (result.strengths  || []).slice(0, 3),
      improvements:     (result.improvements || []).slice(0, 3),
      idealAnswer:      result.idealAnswer || '',
    };

  } catch (err) {
    console.warn(`[evaluationService] Gemini failed for Q${questionId}: ${err.message} — using heuristic fallback`);
    return heuristicEvaluation(questionId, answerText, question);
  }
}

/* ── Batch evaluation ─────────────────────────────────────────────────────── */

/**
 * evaluateAllOpenEndedAnswers
 *
 * Evaluates every answer in a session and computes an overall score + summary.
 * Runs questions sequentially to avoid rate-limiting.
 *
 * @param {object} opts
 * @param {Array}  opts.questions     — session.questions
 * @param {Array}  opts.userAnswers   — session.userAnswers
 * @param {string} opts.jobTitle
 * @param {string} opts.experienceLevel
 *
 * @returns {{ overallScore, overallSummary, evaluations, evaluationSource }}
 */
export async function evaluateAllOpenEndedAnswers({ questions, userAnswers, jobTitle, experienceLevel }) {
  const answerMap = {};
  for (const a of (userAnswers || [])) {
    answerMap[String(a.questionId ?? a.id)] = a.answerText || '';
  }

  const evaluations = [];
  for (const q of (questions || [])) {
    const qId       = String(q.id ?? q._id);
    const answerText = answerMap[qId] || '';

    const ev = await evaluateOpenEndedAnswer({
      questionId:         q.id ?? q._id,
      question:           q.question,
      answerText,
      expectedKeyPoints:  q.expectedKeyPoints || [],
      jobTitle,
      experienceLevel,
    });
    evaluations.push(ev);
  }

  // Overall score = average of individual scores, clamped
  const scores = evaluations.map((e) => e.score);
  const avg    = scores.reduce((a, b) => a + b, 0) / (scores.length || 1);
  const overallScore = clampScore(avg);

  // Determine predominant evaluation source
  const sources     = new Set(evaluations.map((e) => e.evaluationSource));
  const evalSource  = sources.has('gemini') ? (sources.size === 1 ? 'gemini' : 'mixed') : 'fallback';

  // Build a contextual summary
  const geminiCount   = evaluations.filter((e) => e.evaluationSource === 'gemini').length;
  const fallbackCount = evaluations.filter((e) => e.evaluationSource === 'fallback').length;
  const emptyCount    = evaluations.filter((e) => e.evaluationSource === 'empty').length;

  let overallSummary = '';
  if (overallScore >= 8) {
    overallSummary = `Outstanding performance! You scored ${overallScore}/10 overall. Your answers demonstrated strong technical depth, clear communication, and solid practical experience.`;
  } else if (overallScore >= 6) {
    overallSummary = `Good effort — you scored ${overallScore}/10. Your answers showed a solid foundation. Focus on adding more concrete examples and deepening technical explanations to reach the next level.`;
  } else if (overallScore >= 4) {
    overallSummary = `You scored ${overallScore}/10. Some answers were on the right track but lacked depth or specific examples. Review the feedback for each question and practise using the STAR method.`;
  } else {
    overallSummary = `You scored ${overallScore}/10. This session highlighted areas for significant improvement. Study the ideal answers provided and practise articulating your experience with concrete examples.`;
  }

  if (emptyCount > 0) {
    overallSummary += ` Note: ${emptyCount} question${emptyCount > 1 ? 's were' : ' was'} left unanswered.`;
  }

  if (evalSource === 'fallback') {
    overallSummary += ' (Scores are estimates — AI evaluation was unavailable during this session.)';
  } else if (evalSource === 'mixed') {
    overallSummary += ` (${geminiCount} of ${evaluations.length} answers were AI-evaluated; ${fallbackCount + emptyCount} used estimates.)`;
  }

  return {
    overallScore,
    overallSummary,
    evaluations,
    evaluationSource: evalSource,
  };
}
