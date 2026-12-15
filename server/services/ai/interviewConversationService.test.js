import assert from 'node:assert/strict';
import test from 'node:test';
import { generateInterviewerTurn } from './interviewConversationService.js';

const session = {
  jobTitle: 'MERN Stack Developer',
  experienceLevel: 'Junior',
  difficulty: 'medium',
  questions: [
    { id: 1, question: 'How did you structure the React frontend in your project?' },
    { id: 2, question: 'How do you validate API input in Express?' },
  ],
  userAnswers: [{ questionId: 1, answerText: 'I separated reusable views and used React state for the form.' }],
};

test('generates one contextual follow-up with private evaluation notes', async () => {
  const result = await generateInterviewerTurn({
    session,
    question: session.questions[0],
    answerText: 'I separated reusable views and used React state for the form.',
    generate: async () => ({
      interviewerResponse: 'You made the form state explicit and reused the views.',
      followUpQuestion: 'How did you prevent stale form state when the user changed projects?',
      followUpExpectedKeyPoints: ['Reset state on project change', 'Explain how the behavior was verified'],
      followUpIdealAnswer: 'Describe a concrete state reset approach and its verification.',
    }),
  });

  assert.equal(result.followUpQuestion, 'How did you prevent stale form state when the user changed projects?');
  assert.equal(result.followUpExpectedKeyPoints.length, 2);
});

test('retries malformed structured output and excludes follow-ups when disallowed', async () => {
  let calls = 0;
  const result = await generateInterviewerTurn({
    session,
    question: session.questions[1],
    answerText: 'I validate required fields and reject malformed input.',
    allowFollowUp: false,
    generate: async () => {
      calls += 1;
      if (calls === 1) return { interviewerResponse: 'Thanks for explaining that.', followUpQuestion: 'Why?', followUpExpectedKeyPoints: [], followUpIdealAnswer: '' };
      return { interviewerResponse: 'That covers the validation approach well.', followUpQuestion: '', followUpExpectedKeyPoints: [], followUpIdealAnswer: '' };
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.followUpQuestion, '');
});

test('rejects a repeated interview question after the corrective retry limit', async () => {
  await assert.rejects(() => generateInterviewerTurn({
    session,
    question: session.questions[0],
    answerText: 'I separated reusable views.',
    maxAttempts: 1,
    generate: async () => ({
      interviewerResponse: 'You described how the views were organized.',
      followUpQuestion: 'How did you structure the React frontend in your project?',
      followUpExpectedKeyPoints: ['Describe the view structure', 'Explain the reuse'],
      followUpIdealAnswer: 'Explain the reusable view structure.',
    }),
  }), /Could not continue the AI interview/);
});
