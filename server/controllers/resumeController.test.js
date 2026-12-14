import assert from 'node:assert/strict';
import test from 'node:test';

delete process.env.GEMINI_API_KEY;
delete process.env.GENAI_API_KEY;

const { extractResumeData } = await import('./resumeController.js');

test('local resume parsing extracts skills and roles without Gemini', () => {
  const parsed = extractResumeData(
    'Senior Engineer with five years of experience building JavaScript and React applications.'
  );

  assert.deepEqual(parsed.skills, ['JavaScript', 'React']);
  assert.equal(parsed.experienceLevel, 'Senior');
  assert.deepEqual(parsed.pastRoles, ['Senior Engineer with five years of experience building JavaScript and React applications.']);
  assert.ok(parsed.summary.length > 0);
});
