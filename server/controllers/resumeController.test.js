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

test('local parser extracts project technology and identifies a fresher profile', () => {
  const parsed = extractResumeData(
    'Fresher\nSkills: Python, Django, PostgreSQL\nProjects:\n- Study Tracker | Django app built with Python and PostgreSQL\nEducation:\n- BSc Computer Science'
  );

  assert.equal(parsed.experienceLevel, 'Fresher');
  assert.ok(parsed.skills.includes('Python'));
  assert.ok(parsed.frameworks.includes('Django'));
  assert.ok(parsed.databases.includes('PostgreSQL'));
  assert.ok(parsed.projects.some((project) => project.name.includes('Study Tracker')));
  assert.ok(parsed.education.some((item) => item.includes('BSc Computer Science')));
});
