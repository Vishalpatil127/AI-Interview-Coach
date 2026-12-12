import assert from 'node:assert/strict';
import test from 'node:test';

delete process.env.GEMINI_API_KEY;
delete process.env.GENAI_API_KEY;

const { unavailablePerformanceAnalysis } = await import('./performanceAnalysisService.js');
const { evaluateAllOpenEndedAnswers } = await import('./interviewEvaluationService.js');

test('MCQ scores use verified correctness and leave unobservable skills unscored', () => {
  const analysis = unavailablePerformanceAnalysis({
    sessionType: 'mcq',
    questions: [
      { id: 1, question: 'Which approach is correct?' },
      { id: 2, question: 'Which choice is safest?' },
    ],
    userAnswers: [
      { questionId: 1, selectedAnswer: 'Correct option' },
      { questionId: 2, selectedAnswer: 'Incorrect option' },
    ],
    evaluations: [
      { questionId: 1, isCorrect: true },
      { questionId: 2, isCorrect: false },
    ],
  });

  assert.equal(analysis.categories.technicalKnowledge.score, 5);
  assert.equal(analysis.categories.answerRelevance.score, 5);
  assert.equal(analysis.categories.conceptualUnderstanding.score, 5);
  assert.equal(analysis.categories.problemSolvingAbility.score, null);
  assert.equal(analysis.categories.communicationSkills.score, null);
  assert.equal(analysis.status, 'partial');
});

test('open-ended scores are withheld when Gemini analysis is unavailable', () => {
  const analysis = unavailablePerformanceAnalysis({
    sessionType: 'ai-mock',
    questions: [{ id: 1, question: 'Explain your approach.' }],
    userAnswers: [{ questionId: 1, answerText: 'I would investigate the issue.' }],
    evaluations: [],
  });

  assert.equal(analysis.status, 'unavailable');
  assert.ok(Object.values(analysis.categories).every((category) => category.score === null));
  assert.deepEqual(analysis.strongTopics, []);
});

test('open-ended session scores are not estimated from answer length', async () => {
  const result = await evaluateAllOpenEndedAnswers({
    questions: [{ id: 1, question: 'Explain a system design decision.' }],
    userAnswers: [{ questionId: 1, answerText: 'I used caching to reduce repeated database reads.' }],
    jobTitle: 'Engineer',
  });

  assert.equal(result.overallScore, null);
  assert.equal(result.evaluationSource, 'unavailable');
  assert.equal(result.evaluations[0].score, null);
});
