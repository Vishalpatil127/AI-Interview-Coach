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
 *   'gemini'       — rubric-based AI evaluation
 *   'unavailable'  — no score assigned because Gemini could not evaluate
 *   'empty'        — answer was blank or too short to assess
 */

import { generateJSON, isGeminiConfigured } from './geminiClient.js';

/* ── Constants ────────────────────────────────────────────────────────────── */

const SCORE_MIN           = 0;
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
    score: 0,
    evaluationSource: 'empty',
    rubric: null,
    strengths: [],
    improvements: [
      'No assessable answer was provided for this question.',
      'Provide a complete attempt so your understanding can be evaluated.',
    ],
    idealAnswer: 'No assessable answer was provided.',
  };
}

function unavailableEvaluation(questionId) {
  return {
    questionId,
    score: null,
    evaluationSource: 'unavailable',
    rubric: null,
    strengths: [],
    improvements: ['A rubric-based score could not be generated because Gemini evaluation is unavailable.'],
    idealAnswer: 'An AI-generated ideal answer is unavailable for this response.',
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
  // An empty answer has no assessable content and does not need an AI call.
  if (!answerText || !answerText.trim()) {
    return emptyAnswerEvaluation(questionId);
  }

  if (!isGeminiConfigured) {
    return unavailableEvaluation(questionId);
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
  0    = No answer or no assessable evidence
  1–2  = Poor / missing / irrelevant
  3–4  = Partial / some understanding shown, with major gaps
  5–6  = Adequate core understanding with notable omissions
  7–8  = Strong and thorough with minor gaps
  9–10 = Exceptional, accurate, and complete

Then provide:
  - overallScore: weighted average (do NOT simply average — use weights: technicalCorrectness 30%, relevance 20%, completeness 15%, problemSolvingApproach 15%, communicationClarity 10%, practicalExamples 10%)
  - strengths: array of 1–3 specific things the candidate did well
  - improvements: array of 1–3 specific, actionable suggestions
  - idealAnswer: a model answer of 150–250 words using the STAR method

Important rules:
  - Score 0 for empty answers
  - Do NOT infer quality from answer length alone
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
        validateEvaluation({
          score: d?.overallScore,
          strengths: d?.strengths,
          improvements: d?.improvements,
          idealAnswer: d?.idealAnswer,
        }) &&
        Object.keys(RUBRIC_WEIGHTS).every((dimension) =>
          typeof d.rubric?.[dimension]?.score === 'number' &&
          typeof d.rubric[dimension].feedback === 'string'
        ),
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
    console.warn(`[evaluationService] Gemini failed for Q${questionId}: ${err.message} — score not assigned`);
    return unavailableEvaluation(questionId);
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

  // Do not publish a partial average when one or more answers could not be evaluated.
  const scores = evaluations.map((evaluation) => evaluation.score);
  const allScored = scores.length > 0 && scores.every((score) => typeof score === 'number' && Number.isFinite(score));
  const overallScore = allScored
    ? clampScore(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    : null;

  // Determine predominant evaluation source
  const sources     = new Set(evaluations.map((e) => e.evaluationSource));
  const evalSource  = sources.has('unavailable')
    ? (sources.has('gemini') ? 'mixed' : 'unavailable')
    : (sources.has('gemini') ? (sources.size === 1 ? 'gemini' : 'mixed') : 'empty');

  // Build a contextual summary
  const geminiCount   = evaluations.filter((e) => e.evaluationSource === 'gemini').length;
  const unavailableCount = evaluations.filter((e) => e.evaluationSource === 'unavailable').length;
  const emptyCount    = evaluations.filter((e) => e.evaluationSource === 'empty').length;

  let overallSummary = '';
  if (overallScore === null) {
    overallSummary = 'No overall score was assigned because Gemini could not evaluate every answer using the rubric.';
  } else if (overallScore >= 8) {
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

  if (evalSource === 'unavailable') {
    overallSummary += ` ${unavailableCount} answer${unavailableCount === 1 ? '' : 's'} could not be evaluated; no estimated score was substituted.`;
  } else if (evalSource === 'mixed') {
    overallSummary += ` (${geminiCount} answers were AI-evaluated; ${unavailableCount} could not be evaluated and ${emptyCount} were unassessable.)`;
  }

  return {
    overallScore,
    overallSummary,
    evaluations,
    evaluationSource: evalSource,
  };
}
