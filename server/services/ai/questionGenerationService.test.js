import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuestionPlan,
  generatePersonalizedQuestions,
  isQuestionTooSimilar,
  normalizeResumeData,
} from './questionGenerationService.js';

const profiles = [
  {
    role: 'Java Developer',
    level: 'Junior',
    resume: {
      skills: ['Java', 'Spring Boot', 'MySQL', 'Hibernate'],
      programmingLanguages: ['Java'],
      frameworks: ['Spring Boot', 'Hibernate'],
      databases: ['MySQL'],
      projects: [{ name: 'Library API', description: 'A REST API using Java and Spring Boot', technologies: ['Java', 'Spring Boot', 'MySQL'], contributions: ['Implemented book search'] }],
    },
  },
  {
    role: 'MERN Stack Developer',
    level: 'Mid-level',
    resume: {
      skills: ['React', 'Node.js', 'Express.js', 'MongoDB'],
      programmingLanguages: ['JavaScript'],
      frameworks: ['React', 'Express.js'],
      databases: ['MongoDB'],
      projects: [{ name: 'Event Planner', description: 'An event management app built with React and Express.js', technologies: ['React', 'Node.js', 'Express.js', 'MongoDB'], contributions: ['Built event search and registration'] }],
    },
  },
  {
    role: 'Python Developer',
    level: 'Fresher',
    resume: {
      skills: ['Python', 'Django', 'PostgreSQL'],
      programmingLanguages: ['Python'],
      frameworks: ['Django'],
      databases: ['PostgreSQL'],
      projects: [{ name: 'Study Tracker', description: 'A Django app for tracking study sessions', technologies: ['Python', 'Django', 'PostgreSQL'], contributions: ['Created study log features'] }],
    },
  },
];

function makeQuestions(profile, prompt) {
  const resume = normalizeResumeData(profile.resume);
  const categories = buildQuestionPlan(resume, 'ai-mock');
  const skills = [...resume.skills, ...resume.programmingLanguages, ...resume.frameworks, ...resume.databases];
  const questions = [];
  let index = 0;
  const angles = [
    'trace the request lifecycle and boundary conditions',
    'compare consistency guarantees with operational cost',
    'diagnose a failure from the observable symptoms',
    'evaluate a migration path and backward compatibility',
    'select a test strategy for an unusual edge case',
    'reason about latency under a burst of concurrent work',
    'review an alternative design and explain the trade-off',
    'identify a security risk and a practical mitigation',
    'prioritize the first three debugging steps',
    'explain how you would measure the user impact',
    'outline a safe rollout and rollback procedure',
    'show how you would communicate a blocked dependency',
    'assess data integrity during a partial failure',
    'justify a decision with evidence rather than preference',
    'describe the most useful lesson for a future iteration',
  ];

  for (const { category, count } of categories) {
    for (let offset = 0; offset < count; offset += 1) {
      const project = resume.projects[0];
      const skill = category === 'project'
        ? project.technologies[offset % project.technologies.length] || ''
        : skills[(index + offset) % skills.length] || profile.role;
      const angle = angles[index];
      const question = category === 'project'
        ? `For ${profile.role}, analyze ${project.name}: how did ${skill || 'this project'} support the documented feature? Please ${angle}.`
        : category === 'job-role'
          ? `For ${profile.role}, assess this ${skill} decision. Please ${angle}.`
          : `Discuss ${category} evidence involving ${skill}. Please ${angle}.`;
      questions.push({
        questionId: String(index + 1),
        question,
        category,
        topic: `${skill} ${category} ${index}`,
        difficulty: 'medium',
        relatedSkill: skill,
        questionType: 'open-ended',
        expectedKeyPoints: ['Explain the decision', 'Relate the answer to evidence'],
        idealAnswer: `A strong answer discusses ${skill} and relevant evidence.`,
      });
      index += 1;
    }
  }
  assert.ok(prompt.includes(profile.role));
  assert.ok(prompt.includes(profile.level));
  return questions;
}

test('three distinct resume/role profiles produce distinct, evidence-linked question sets', async () => {
  const sets = [];
  for (const profile of profiles) {
    let capturedPrompt = '';
    const questions = await generatePersonalizedQuestions({
      resume: profile.resume,
      jobTitle: profile.role,
      experienceLevel: profile.level,
      difficulty: 'medium',
      sessionType: 'ai-mock',
      generate: async ({ prompt }) => {
        capturedPrompt = prompt;
        return makeQuestions(profile, prompt);
      },
    });
    assert.equal(questions.length, 15);
    assert.ok(capturedPrompt.includes(profile.resume.skills[0]));
    assert.ok(questions.some((item) => item.question.includes(profile.resume.projects[0].name)));
    sets.push(questions.map((item) => item.question).join('\n'));
  }

  assert.notEqual(sets[0], sets[1]);
  assert.notEqual(sets[1], sets[2]);
  assert.notEqual(sets[0], sets[2]);
  assert.match(sets[0], /Spring Boot|Hibernate|MySQL/);
  assert.match(sets[1], /React|Node\.js|Express\.js|MongoDB/);
  assert.match(sets[2], /Python|Django|PostgreSQL/);
});

test('corrective retry is attempted when Gemini output fails validation', async () => {
  const profile = profiles[0];
  let calls = 0;
  const result = await generatePersonalizedQuestions({
    resume: profile.resume,
    jobTitle: profile.role,
    experienceLevel: profile.level,
    sessionType: 'ai-mock',
    generate: async ({ prompt }) => {
      calls += 1;
      if (calls === 1) return [];
      assert.match(prompt, /Corrective validation feedback/);
      return makeQuestions(profile, prompt);
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.length, 15);
});

test('MCQ generation preserves four choices and the backend-only answer index', async () => {
  const profile = profiles[1];
  const questions = await generatePersonalizedQuestions({
    resume: profile.resume,
    jobTitle: profile.role,
    experienceLevel: profile.level,
    difficulty: 'hard',
    sessionType: 'mcq',
    generate: async ({ prompt }) => makeQuestions(profile, prompt).map((question) => ({
      ...question,
      questionType: 'mcq',
      difficulty: 'hard',
      options: ['Option A', 'Option B', 'Option C', 'Option D'],
      correctAnswer: 2,
    })),
  });

  assert.equal(questions.length, 15);
  assert.ok(questions.every((question) => question.choices.length === 4));
  assert.ok(questions.every((question) => question.correctAnswer === 2));
  assert.ok(questions.every((question) => question.difficulty === 'hard'));
});

test('question history uses semantic token overlap to identify near duplicates', () => {
  assert.equal(
    isQuestionTooSimilar(
      'How did you design authentication for your Spring Boot project?',
      ['Explain how authentication was designed in the Spring Boot application.']
    ),
    true
  );
  assert.equal(
    isQuestionTooSimilar(
      'How would you optimize a MongoDB aggregation pipeline?',
      ['Describe the lifecycle of a React component.']
    ),
    false
  );
});
