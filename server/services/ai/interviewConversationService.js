import { generateJSON, isGeminiConfigured } from '../geminiClient.js';
import { isQuestionTooSimilar } from './questionGenerationService.js';

const MAX_ATTEMPTS = 2;

const responseSchema = {
  type: 'object',
  properties: {
    interviewerResponse: { type: 'string' },
    followUpQuestion: { type: 'string' },
    followUpExpectedKeyPoints: { type: 'array', items: { type: 'string' } },
    followUpIdealAnswer: { type: 'string' },
  },
  required: ['interviewerResponse', 'followUpQuestion', 'followUpExpectedKeyPoints', 'followUpIdealAnswer'],
};

function isValidTurn(result, allowFollowUp) {
  if (!result || typeof result.interviewerResponse !== 'string' ||
      result.interviewerResponse.trim().length < 5 || result.interviewerResponse.length > 260 ||
      typeof result.followUpQuestion !== 'string' ||
      !Array.isArray(result.followUpExpectedKeyPoints) ||
      typeof result.followUpIdealAnswer !== 'string') return false;

  if (!allowFollowUp) {
    return result.followUpQuestion.trim() === '' &&
      result.followUpExpectedKeyPoints.length === 0 &&
      result.followUpIdealAnswer.length === 0;
  }
  if (!result.followUpQuestion.trim()) {
    return result.followUpExpectedKeyPoints.length === 0 && result.followUpIdealAnswer.length === 0;
  }
  return result.followUpQuestion.trim().length >= 15 &&
    result.followUpExpectedKeyPoints.length >= 2 &&
    result.followUpExpectedKeyPoints.length <= 4 &&
    result.followUpIdealAnswer.trim().length > 0;
}

export async function generateInterviewerTurn({
  session,
  question,
  answerText,
  allowFollowUp = true,
  generate = generateJSON,
  maxAttempts = MAX_ATTEMPTS,
}) {
  if (!isGeminiConfigured && generate === generateJSON) {
    throw new Error('Gemini is unavailable. Your answer is saved; please retry to continue the interview.');
  }

  const history = (session.questions || [])
    .filter((item) => String(item.id) !== String(question.id))
    .map((item) => `${item.question}`)
    .filter(Boolean)
    .slice(-30);
  const priorAnswers = (session.userAnswers || [])
    .filter((item) => String(item.questionId) !== String(question.id) && item.answerText)
    .slice(-8)
    .map((item) => {
      const priorQuestion = session.questions.find((entry) => String(entry.id) === String(item.questionId));
      return `Q: ${priorQuestion?.question || ''}\nA: ${item.answerText.slice(0, 1000)}`;
    });

  let correctiveFeedback = '';
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await generate({
        prompt: `You are a professional, warm technical interviewer in a live interview.

Candidate role: ${session.jobTitle}
Experience level: ${session.experienceLevel || 'Fresher'}
Current difficulty: ${session.difficulty || 'medium'}
Current question: ${question.question}
Expected answer points (private rubric): ${(question.expectedKeyPoints || []).join('; ') || 'Use the question and role context.'}
Candidate answer: ${answerText.slice(0, 4000)}

Recent interview conversation:
${priorAnswers.join('\n\n') || 'No previous answers yet.'}

Previously asked questions (do not repeat): ${JSON.stringify(history)}
Can ask a follow-up: ${allowFollowUp ? 'yes, only if the answer gives a specific useful thread to explore or needs clarification' : 'no'}

Return a short natural interviewer response that acknowledges a specific point from the candidate's answer and smoothly transitions. Do not score, criticize, invent candidate experience, or give evaluation feedback.
If follow-up is allowed and genuinely useful, ask at most one concise follow-up grounded in the answer and role. Otherwise set followUpQuestion and followUpIdealAnswer to empty strings and followUpExpectedKeyPoints to an empty array.
Use the answer as a difficulty signal: probe deeper trade-offs when it is accurate and specific; ask a focused clarification when it is partial or vague. Keep follow-ups appropriate to the candidate's experience level and selected difficulty; do not ask senior system-design questions of a fresher.
Use only a documented project/skill from the current question and candidate answer; never fabricate project details.
${correctiveFeedback ? `Correct the previous invalid response: ${correctiveFeedback}` : ''}
Return JSON only.`,
        responseSchema,
        context: 'AI interview conversation',
      });

      if (!isValidTurn(result, allowFollowUp)) throw new Error('Gemini returned an invalid interviewer turn.');
      if (result.followUpQuestion.trim() &&
          isQuestionTooSimilar(result.followUpQuestion, [question.question, ...history])) {
        throw new Error('Gemini repeated a previous interview question.');
      }
      return {
        interviewerResponse: result.interviewerResponse.trim(),
        followUpQuestion: result.followUpQuestion.trim(),
        followUpExpectedKeyPoints: result.followUpExpectedKeyPoints,
        followUpIdealAnswer: result.followUpIdealAnswer,
      };
    } catch (error) {
      lastError = error;
      correctiveFeedback = error.message || 'Return a valid, non-repeating interviewer turn.';
    }
  }

  throw new Error(`Could not continue the AI interview. ${lastError?.message || 'Please retry.'}`);
}
