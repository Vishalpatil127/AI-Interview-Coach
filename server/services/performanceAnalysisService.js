import { generateJSON, isGeminiConfigured } from './geminiClient.js';

const CATEGORY_DEFINITIONS = {
  technicalKnowledge: {
    label: 'Technical Knowledge',
    criterion: 'Accuracy and depth of role-specific technical facts, methods, and trade-offs.',
  },
  problemSolvingAbility: {
    label: 'Problem-Solving Ability',
    criterion: 'How logically the answer frames a problem, explains steps, evaluates options, and validates a solution.',
  },
  communicationSkills: {
    label: 'Communication Skills',
    criterion: 'Clarity, organization, precision, and understandable explanation.',
  },
  answerRelevance: {
    label: 'Answer Relevance',
    criterion: 'How directly and completely the answer addresses the question asked.',
  },
  conceptualUnderstanding: {
    label: 'Conceptual Understanding',
    criterion: 'Understanding of why a concept works, its relationships, assumptions, and limitations.',
  },
};

const CATEGORY_KEYS = Object.keys(CATEGORY_DEFINITIONS);
const MCQ_CATEGORIES = ['technicalKnowledge', 'answerRelevance', 'conceptualUnderstanding'];
const SCORE_ANCHORS = [
  { range: '0', description: 'No answer or no assessable evidence.' },
  { range: '1–2', description: 'Mostly incorrect, irrelevant, or unsupported.' },
  { range: '3–4', description: 'Partially correct, with major gaps or confusion.' },
  { range: '5–6', description: 'Adequate core understanding, but notable omissions remain.' },
  { range: '7–8', description: 'Strong, relevant answer with only minor gaps.' },
  { range: '9–10', description: 'Accurate, complete, well-reasoned, and precise.' },
];

const MAX_EVIDENCE_ITEMS = 5;

function normalizedText(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function quoteExists(quote, sourceText) {
  const normalizedQuote = normalizedText(quote);
  return Boolean(normalizedQuote && normalizedText(sourceText).includes(normalizedQuote));
}

function roundScore(value) {
  return Number(value.toFixed(1));
}

function rubricMetadata() {
  return {
    scale: '0–10; category scores are averaged across the session and rounded to one decimal.',
    anchors: SCORE_ANCHORS,
    categories: Object.entries(CATEGORY_DEFINITIONS).map(([key, definition]) => ({
      key,
      ...definition,
    })),
  };
}

function makeAnswerMap(userAnswers = []) {
  return new Map(userAnswers.map((answer) => [
    String(answer.questionId ?? answer.id ?? ''),
    answer,
  ]));
}

function getEvidenceSource(question, answer, source) {
  if (source === 'question') return question?.question || '';
  return answer?.answerText || answer?.selectedAnswer || '';
}

function validateEvidenceItems(items, questionMap, answerMap, { allowQuestion = true, minimum = 0 } = {}) {
  if (!Array.isArray(items) || items.length < minimum) return false;
  return items.every((item) => {
    if (!item || typeof item.questionId !== 'string' || typeof item.quote !== 'string') return false;
    const question = questionMap.get(item.questionId);
    const answer = answerMap.get(item.questionId);
    if (!question || !['answer', 'question'].includes(item.source)) return false;
    if (item.source === 'question' && !allowQuestion) return false;
    return quoteExists(item.quote, getEvidenceSource(question, answer, item.source));
  });
}

function validateQuestionScores(questionScores, questions, answerMap) {
  if (!Array.isArray(questionScores) || questionScores.length !== questions.length) return false;

  const questionIds = new Set(questions.map((question) => String(question.id ?? question._id)));
  const seen = new Set();
  for (const result of questionScores) {
    if (!result || typeof result.questionId !== 'string' || !questionIds.has(result.questionId) || seen.has(result.questionId)) return false;
    seen.add(result.questionId);
    if (!result.categories || typeof result.categories !== 'object') return false;

    const answer = answerMap.get(result.questionId);
    const answerText = answer?.answerText || '';
    for (const key of CATEGORY_KEYS) {
      const category = result.categories[key];
      if (!category || !Number.isInteger(category.score) || category.score < 0 || category.score > 10) return false;
      if (typeof category.feedback !== 'string' || !category.feedback.trim()) return false;
      if (answerText.trim()) {
        if (!quoteExists(category.evidence, answerText)) return false;
      } else if (category.score !== 0 || category.evidence !== '') {
        return false;
      }
    }
  }
  return seen.size === questionIds.size;
}

function validateInsights(result, questions, answers) {
  const questionMap = new Map(questions.map((question) => [
    String(question.id ?? question._id),
    question,
  ]));
  const answerMap = new Map(answers);

  const validTopics = (topics) => Array.isArray(topics) && topics.length <= 8 && topics.every((topic) =>
    topic &&
    typeof topic.topic === 'string' && topic.topic.trim() &&
    typeof topic.rationale === 'string' && topic.rationale.trim() &&
    validateEvidenceItems(topic.evidence, questionMap, answerMap, { minimum: 1 })
  );
  const validMistakes = Array.isArray(result.repeatedMistakes) &&
    result.repeatedMistakes.length <= 8 &&
    result.repeatedMistakes.every((mistake) =>
      mistake &&
      typeof mistake.mistake === 'string' && mistake.mistake.trim() &&
      typeof mistake.rationale === 'string' && mistake.rationale.trim() &&
      validateEvidenceItems(mistake.evidence, questionMap, answerMap, { allowQuestion: false, minimum: 2 }) &&
      new Set(mistake.evidence.map((item) => item.questionId)).size >= 2
    );
  const validSuggestions = Array.isArray(result.suggestions) &&
    result.suggestions.length <= 8 &&
    result.suggestions.every((suggestion) =>
      suggestion &&
      typeof suggestion.suggestion === 'string' && suggestion.suggestion.trim() &&
      typeof suggestion.rationale === 'string' && suggestion.rationale.trim() &&
      Array.isArray(suggestion.questionIds) &&
      suggestion.questionIds.length > 0 &&
      suggestion.questionIds.every((id) => questionMap.has(String(id)))
    );

  return validTopics(result.strongTopics) &&
    validTopics(result.weakTopics) &&
    validMistakes &&
    validSuggestions &&
    typeof result.personalizedFeedback === 'string' && result.personalizedFeedback.trim() &&
    typeof result.overallSummary === 'string' && result.overallSummary.trim();
}

function buildInsightsSchema() {
  const evidenceSchema = {
    type: 'object',
    properties: {
      questionId: { type: 'string' },
      quote: { type: 'string' },
      source: { type: 'string', enum: ['answer', 'question'] },
    },
    required: ['questionId', 'quote', 'source'],
  };
  const topicSchema = {
    type: 'object',
    properties: {
      topic: { type: 'string' },
      rationale: { type: 'string' },
      evidence: { type: 'array', items: evidenceSchema, minItems: 1, maxItems: MAX_EVIDENCE_ITEMS },
    },
    required: ['topic', 'rationale', 'evidence'],
  };

  return {
    type: 'object',
    properties: {
      strongTopics: { type: 'array', items: topicSchema, maxItems: 8 },
      weakTopics: { type: 'array', items: topicSchema, maxItems: 8 },
      repeatedMistakes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            mistake: { type: 'string' },
            rationale: { type: 'string' },
            evidence: { type: 'array', items: evidenceSchema, minItems: 2, maxItems: MAX_EVIDENCE_ITEMS },
          },
          required: ['mistake', 'rationale', 'evidence'],
        },
        maxItems: 8,
      },
      suggestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            suggestion: { type: 'string' },
            rationale: { type: 'string' },
            questionIds: { type: 'array', items: { type: 'string' }, minItems: 1 },
          },
          required: ['suggestion', 'rationale', 'questionIds'],
        },
        maxItems: 8,
      },
      personalizedFeedback: { type: 'string' },
      overallSummary: { type: 'string' },
    },
    required: ['strongTopics', 'weakTopics', 'repeatedMistakes', 'suggestions', 'personalizedFeedback', 'overallSummary'],
  };
}

function buildOpenEndedSchema() {
  const categorySchema = {
    type: 'object',
    properties: {
      score: { type: 'integer' },
      feedback: { type: 'string' },
      evidence: { type: 'string' },
    },
    required: ['score', 'feedback', 'evidence'],
  };
  const categoriesSchema = {
    type: 'object',
    properties: Object.fromEntries(CATEGORY_KEYS.map((key) => [key, categorySchema])),
    required: CATEGORY_KEYS,
  };
  const schema = buildInsightsSchema();
  schema.properties.questionScores = {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        questionId: { type: 'string' },
        categories: categoriesSchema,
      },
      required: ['questionId', 'categories'],
    },
  };
  schema.properties.categoryFeedback = {
    type: 'object',
    properties: Object.fromEntries(CATEGORY_KEYS.map((key) => [key, { type: 'string' }])),
    required: CATEGORY_KEYS,
  };
  schema.required.push('questionScores', 'categoryFeedback');
  return schema;
}

function prepareQuestionData(questions, userAnswers, evaluations, sessionType) {
  const answerMap = makeAnswerMap(userAnswers);
  const evaluationMap = new Map((evaluations || []).map((evaluation) => [
    String(evaluation.questionId ?? ''),
    evaluation,
  ]));
  return questions.map((question) => {
    const questionId = String(question.id ?? question._id);
    const answer = answerMap.get(questionId) || {};
    const evaluation = evaluationMap.get(questionId) || {};
    if (sessionType === 'mcq') {
      return {
        questionId,
        question: question.question,
        selectedAnswer: answer.selectedAnswer || '',
        correctAnswer: evaluation.correctAnswer || '',
        isCorrect: Boolean(evaluation.isCorrect),
      };
    }
    return {
      questionId,
      question: question.question,
      answerText: (answer.answerText || '').slice(0, 3000),
    };
  });
}

function objectiveMcqAnalysis(questions, userAnswers, evaluations) {
  const answerMap = makeAnswerMap(userAnswers);
  const evaluationMap = new Map((evaluations || []).map((evaluation) => [
    String(evaluation.questionId ?? ''),
    evaluation,
  ]));
  const total = questions.length;
  const correct = questions.reduce((count, question) => {
    const id = String(question.id ?? question._id);
    return count + (evaluationMap.get(id)?.isCorrect ? 1 : 0);
  }, 0);
  const score = total ? roundScore((correct / total) * 10) : null;
  const evidence = questions.slice(0, MAX_EVIDENCE_ITEMS).flatMap((question) => {
    const questionId = String(question.id ?? question._id);
    const answer = answerMap.get(questionId);
    if (!answer?.selectedAnswer) return [];
    return [{ questionId, quote: answer.selectedAnswer, source: 'answer' }];
  });
  const objectiveFeedback = `${correct} of ${total} questions were answered correctly. This score reflects verified answer accuracy only.`;

  return {
    technicalKnowledge: { score, feedback: objectiveFeedback, evidence, assessment: 'objective_mcq' },
    problemSolvingAbility: {
      score: null,
      feedback: 'Not assessed: selecting an option does not show the reasoning process.',
      evidence: [],
      assessment: 'not_assessed',
    },
    communicationSkills: {
      score: null,
      feedback: 'Not assessed: written or spoken communication was not captured in this multiple-choice session.',
      evidence: [],
      assessment: 'not_assessed',
    },
    answerRelevance: { score, feedback: objectiveFeedback, evidence, assessment: 'objective_mcq' },
    conceptualUnderstanding: { score, feedback: objectiveFeedback, evidence, assessment: 'objective_mcq' },
  };
}

export function unavailablePerformanceAnalysis({ sessionType, questions, userAnswers, evaluations, reason }) {
  const isMcq = sessionType === 'mcq';
  return {
    status: isMcq ? 'partial' : 'unavailable',
    source: isMcq ? 'verified_mcq_answers' : null,
    message: reason || (isMcq
      ? 'Objective answer scores are available. Configure Gemini before your next interview to generate personalized topics and feedback.'
      : 'Detailed AI performance analysis is unavailable for this session. Configure Gemini before your next interview.'),
    categories: isMcq
      ? objectiveMcqAnalysis(questions, userAnswers, evaluations)
      : Object.fromEntries(CATEGORY_KEYS.map((key) => [key, {
        score: null,
        feedback: 'Not assessed because Gemini analysis is unavailable.',
        evidence: [],
        assessment: 'unavailable',
      }])),
    questionScores: [],
    strongTopics: [],
    weakTopics: [],
    personalizedFeedback: '',
    repeatedMistakes: [],
    suggestions: [],
    overallSummary: isMcq
      ? 'Multiple-choice performance is calculated from verified correct answers. Personalized analysis requires Gemini.'
      : 'No category scores were generated because the answer evidence could not be analyzed by Gemini.',
    rubric: rubricMetadata(),
  };
}

export async function analyzeInterviewPerformance({
  questions = [],
  userAnswers = [],
  evaluations = [],
  jobTitle = '',
  experienceLevel = '',
  sessionType = 'ai-mock',
}) {
  const isMcq = sessionType === 'mcq';
  const answers = makeAnswerMap(userAnswers);
  const objectiveCategories = isMcq ? objectiveMcqAnalysis(questions, userAnswers, evaluations) : null;

  if (!isGeminiConfigured) {
    return unavailablePerformanceAnalysis({
      sessionType,
      questions,
      userAnswers,
      evaluations,
    });
  }

  const questionData = prepareQuestionData(questions, userAnswers, evaluations, sessionType);
  const rubric = rubricMetadata();
  const prompt = `You are a calibrated senior interview evaluator. Analyze only the supplied questions and candidate answers for ${jobTitle || 'the target role'} (${experienceLevel || 'unspecified level'}).

Evaluation rubric:
${JSON.stringify(rubric)}

Scoring rules:
- For open-ended answers, return one integer score from 0 to 10 for each of the five rubric categories for every question.
- Score 0 means no answer or no assessable evidence. Use the anchor ranges exactly; do not reward length by itself.
- Scores must be supported by the candidate's actual answer. For every non-empty answer and every category, evidence must be a short verbatim substring from that answer. Do not paraphrase evidence.
- For an empty answer, all five category scores must be 0 and evidence must be an empty string.
- For multiple-choice sessions, do not produce questionScores or category scores. Multiple choice cannot demonstrate reasoning or communication. Use the supplied verified correctness and selected options only when describing strengths, weak topics, and advice.
- Never infer personal history, skills, or repeated mistakes that are not supported by the supplied session.
- A repeated mistake must be demonstrated by at least two different candidate answers, with a verbatim answer quote for each.
- A topic insight must cite an exact quote from an answer, or a quote from its question when the answer is blank. Set evidence.source accordingly.
- Suggestions must be specific and linked to one or more supplied question IDs.
- Keep evidence concise. Return empty topic/mistake arrays when the data does not support them.

Session data:
${JSON.stringify(questionData)}

Return valid JSON only.`;

  const result = await generateJSON({
    prompt,
    responseSchema: isMcq ? buildInsightsSchema() : buildOpenEndedSchema(),
    context: 'Interview performance analysis',
    validate: (data) => {
      if (!data || !validateInsights(data, questions, answers)) return false;
      if (isMcq) return true;
      return validateQuestionScores(data.questionScores, questions, answers) &&
        data.categoryFeedback &&
        CATEGORY_KEYS.every((key) => typeof data.categoryFeedback[key] === 'string' && data.categoryFeedback[key].trim());
    },
  });

  const categories = isMcq
    ? objectiveCategories
    : Object.fromEntries(CATEGORY_KEYS.map((key) => {
      const ratings = result.questionScores.map((item) => item.categories[key].score);
      const score = ratings.length
        ? roundScore(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length)
        : null;
      const evidence = result.questionScores
        .filter((item) => item.categories[key].evidence)
        .slice(0, MAX_EVIDENCE_ITEMS)
        .map((item) => ({
          questionId: item.questionId,
          quote: item.categories[key].evidence,
          source: 'answer',
        }));
      return [key, {
        score,
        feedback: result.categoryFeedback[key],
        evidence,
        assessment: 'gemini_rubric',
      }];
    }));

  return {
    status: 'complete',
    source: isMcq ? 'verified_mcq_answers_and_gemini_insights' : 'gemini_rubric',
    message: isMcq
      ? 'MCQ scores reflect verified answer accuracy; reasoning and communication are not assessed by this format.'
      : '',
    categories,
    questionScores: isMcq
      ? []
      : result.questionScores.map((item) => ({
        questionId: item.questionId,
        categories: Object.fromEntries(CATEGORY_KEYS.map((key) => [key, {
          score: item.categories[key].score,
          feedback: item.categories[key].feedback,
          evidence: item.categories[key].evidence,
        }])),
      })),
    strongTopics: result.strongTopics,
    weakTopics: result.weakTopics,
    personalizedFeedback: result.personalizedFeedback,
    repeatedMistakes: result.repeatedMistakes,
    suggestions: result.suggestions,
    overallSummary: result.overallSummary,
    rubric,
  };
}
