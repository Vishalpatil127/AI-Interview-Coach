import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRoadmapSignals, createRoadmapValidator } from './learningRoadmapService.js';

test('roadmap signals contain only evidence-backed weak topics and retain strong areas', () => {
  const sessions = [
    {
      _id: 'session-new',
      evaluationResult: {
        performanceAnalysis: {
          weakTopics: [{ topic: 'React Hooks', rationale: 'Missed dependency handling.' }],
          strongTopics: [{ topic: 'HTTP APIs', rationale: 'Clear endpoint trade-offs.' }],
        },
      },
    },
    {
      _id: 'session-old',
      evaluationResult: {
        performanceAnalysis: {
          weakTopics: [{ topic: 'React Hooks', rationale: 'Repeated effect cleanup confusion.' }],
          strongTopics: [{ topic: 'JavaScript', rationale: 'Accurate core language answers.' }],
        },
      },
    },
  ];

  const signals = buildRoadmapSignals(sessions);
  assert.deepEqual(signals.weakTopics.map((item) => item.topic), ['React Hooks']);
  assert.equal(signals.weakTopics[0].sessionCount, 2);
  assert.deepEqual(signals.strongTopics.map((item) => item.topic), ['HTTP APIs', 'JavaScript']);
});

test('a topic most recently identified as strong is not recommended as a weakness', () => {
  const sessions = [
    {
      _id: 'session-new',
      evaluationResult: { performanceAnalysis: { weakTopics: [], strongTopics: [{ topic: 'JWT', rationale: 'Sound token lifecycle.' }] } },
    },
    {
      _id: 'session-old',
      evaluationResult: { performanceAnalysis: { weakTopics: [{ topic: 'JWT', rationale: 'Confused refresh and access tokens.' }], strongTopics: [] } },
    },
  ];

  const signals = buildRoadmapSignals(sessions);
  assert.deepEqual(signals.weakTopics, []);
  assert.deepEqual(signals.strongTopics.map((item) => item.topic), ['JWT']);
});

test('roadmap generation rejects tasks that are not tied to an identified weak topic', () => {
  const validate = createRoadmapValidator([{ topic: 'React Hooks' }]);
  const result = {
    summary: 'A focused React Hooks study plan.',
    tasks: Array.from({ length: 7 }, (_, index) => ({
      day: index + 1,
      title: `Practice ${index + 1}`,
      description: 'Build and verify a focused example.',
      topic: 'React Hooks',
      category: 'Frontend',
      difficulty: 'medium',
      estimatedMinutes: 45,
      objectives: ['Explain the concept', 'Apply it in a small example'],
    })),
  };

  assert.equal(validate(result), true);
  assert.equal(validate({
    ...result,
    tasks: result.tasks.map((task, index) => index === 0 ? { ...task, topic: 'Random Python' } : task),
  }), false);
});
