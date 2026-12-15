import InterviewSession from '../../models/InterviewSession.js';
import Resume from '../../models/Resume.js';
import { generateJSON, isGeminiConfigured } from '../geminiClient.js';

const QUESTION_COUNT = 15;
const HISTORY_SESSION_LIMIT = 20;
const MAX_CORRECTIVE_ATTEMPTS = 2;
const configuredSimilarityThreshold = Number(process.env.QUESTION_SIMILARITY_THRESHOLD);
const SIMILARITY_THRESHOLD = Number.isFinite(configuredSimilarityThreshold) &&
  configuredSimilarityThreshold >= 0 && configuredSimilarityThreshold <= 1
  ? configuredSimilarityThreshold
  : 0.78;

const CATEGORY_DISTRIBUTION = [
  ['resume-technical', 4],
  ['job-role', 3],
  ['project', 3],
  ['problem-solving', 2],
  ['scenario', 2],
  ['behavioral', 1],
];

const DIFFICULTY_GUIDANCE = {
  easy: 'Use fundamentals, clear definitions, and straightforward examples. Keep advanced architecture and optimization out.',
  medium: 'Use practical implementation decisions, common debugging, and moderate trade-offs.',
  hard: 'Use deeper technical trade-offs, performance, architecture, and realistic debugging appropriate to the candidate level.',
};
const ROLE_FOCUS = [
  [/mern/, ['JavaScript', 'React', 'Node.js', 'Express', 'MongoDB']],
  [/java/, ['Java', 'Spring Boot', 'Hibernate', 'SQL', 'JVM']],
  [/python/, ['Python', 'Django', 'Flask', 'FastAPI', 'SQL']],
  [/front.?end/, ['HTML', 'CSS', 'JavaScript', 'React', 'Angular', 'Vue', 'accessibility']],
  [/back.?end/, ['API design', 'authentication', 'databases', 'caching', 'security']],
  [/full.?stack/, ['frontend', 'API design', 'databases', 'authentication', 'deployment']],
  [/data analyst/, ['SQL', 'Python', 'Excel', 'statistics', 'data visualization']],
  [/data scientist/, ['Python', 'statistics', 'machine learning', 'data analysis', 'model evaluation']],
  [/devops/, ['Linux', 'Docker', 'Kubernetes', 'CI/CD', 'Terraform', 'cloud']],
  [/cloud/, ['AWS', 'Azure', 'GCP', 'networking', 'IAM', 'infrastructure as code']],
  [/qa|quality assurance|test engineer/, ['test design', 'automation', 'Selenium', 'Playwright', 'API testing']],
  [/software engineer/, ['data structures', 'algorithms', 'testing', 'system design', 'debugging']],
];
const SIMILARITY_STOP_WORDS = new Set([
  'and', 'are', 'did', 'for', 'from', 'have', 'how', 'into', 'the', 'this',
  'that', 'their', 'then', 'they', 'using', 'was', 'were', 'what', 'when',
  'where', 'which', 'who', 'why', 'with', 'would', 'your', 'you', 'tell',
  'describe', 'explain', 'discuss', 'walk', 'through',
]);

const normalizeText = (value = '') => value.toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').trim();

function tokens(value) {
  return new Set(normalizeText(value).split(/\s+/)
    .map((token) => {
      if (token === 'application' || token === 'app') return 'project';
      if (token.endsWith('ed') && token.length > 5) return token.slice(0, -2);
      return token;
    })
    .filter((token) => token.length > 2 && !SIMILARITY_STOP_WORDS.has(token)));
}

export function questionSimilarity(left, right) {
  const leftTokens = tokens(left);
  const rightTokens = tokens(right);
  if (!leftTokens.size || !rightTokens.size) return 0;
  const intersection = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  return (2 * intersection) / (leftTokens.size + rightTokens.size);
}

export function isQuestionTooSimilar(question, previousQuestions = [], threshold = SIMILARITY_THRESHOLD) {
  return previousQuestions.some((previous) => questionSimilarity(question, previous) >= threshold);
}

function asStrings(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()) : [];
}

export function normalizeResumeData(resume = {}) {
  const parsed = resume.parsedData || resume;
  return {
    skills: asStrings(parsed.skills),
    programmingLanguages: asStrings(parsed.programmingLanguages),
    frameworks: asStrings(parsed.frameworks),
    databases: asStrings(parsed.databases),
    tools: asStrings(parsed.tools),
    projects: Array.isArray(parsed.projects) ? parsed.projects.filter((project) => project && typeof project === 'object').map((project) => ({
      name: typeof project.name === 'string' ? project.name.trim() : '',
      description: typeof project.description === 'string' ? project.description.trim() : '',
      technologies: asStrings(project.technologies),
      contributions: asStrings(project.contributions),
    })).filter((project) => project.name || project.description) : [],
    workExperience: asStrings(parsed.workExperience),
    internships: asStrings(parsed.internships),
    certifications: asStrings(parsed.certifications),
    education: asStrings(parsed.education),
    pastRoles: asStrings(parsed.pastRoles),
    experienceLevel: parsed.experienceLevel || '',
    areasOfSpecialization: asStrings(parsed.areasOfSpecialization),
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
  };
}

export function buildQuestionPlan(resume, sessionType = 'ai-mock') {
  const distribution = new Map(CATEGORY_DISTRIBUTION);
  const hasTechnicalEvidence = Boolean(
    resume.skills.length || resume.programmingLanguages.length || resume.frameworks.length ||
    resume.databases.length || resume.tools.length
  );
  if (!resume.projects.length) {
    distribution.set('project', 0);
    distribution.set('resume-technical', distribution.get('resume-technical') + 2);
    distribution.set('job-role', distribution.get('job-role') + 1);
  }
  if (!hasTechnicalEvidence && !resume.projects.length) {
    const remainingTechnicalCount = distribution.get('resume-technical');
    distribution.set('resume-technical', 0);
    distribution.set('job-role', distribution.get('job-role') + remainingTechnicalCount);
  }
  return [...distribution.entries()].map(([category, count]) => ({ category, count })).filter(({ count }) => count > 0);
}

export function buildQuestionPrompt({
  resume,
  jobTitle,
  experienceLevel,
  difficulty,
  sessionType,
  history = [],
  weakTopics = [],
  correctiveFeedback = '',
}) {
  const plan = buildQuestionPlan(resume, sessionType);
  const jobSkills = [...resume.skills, ...resume.programmingLanguages, ...resume.frameworks, ...resume.databases, ...resume.tools];
  const roleFocus = ROLE_FOCUS.find(([pattern]) => pattern.test(jobTitle.toLowerCase()))?.[1] || ['role fundamentals', 'problem solving', 'testing'];
  const roleRelevantSkills = jobSkills.filter((skill) =>
    roleFocus.some((focus) => normalizeText(skill).includes(normalizeText(focus)) || normalizeText(focus).includes(normalizeText(skill)))
  );
  const categories = plan.map(({ category, count }) => `${category}: ${count}`).join(', ');
  const experience = experienceLevel || resume.experienceLevel || 'Fresher';
  const priorQuestions = history.slice(0, 100).map((entry) => entry.question).filter(Boolean);

  return `You are a senior technical interviewer generating a personalized ${sessionType === 'mcq' ? 'multiple-choice' : 'open-ended'} interview.

Candidate profile (use only evidence present; never infer or fabricate):
- Selected role: ${jobTitle}
- Experience level: ${experience}
- Selected difficulty: ${difficulty}. ${DIFFICULTY_GUIDANCE[difficulty] || DIFFICULTY_GUIDANCE.medium}
- Skills: ${resume.skills.join(', ') || 'not extracted'}
- Languages: ${resume.programmingLanguages.join(', ') || 'not extracted'}
- Frameworks/libraries: ${resume.frameworks.join(', ') || 'not extracted'}
- Databases: ${resume.databases.join(', ') || 'not extracted'}
- Tools: ${resume.tools.join(', ') || 'not extracted'}
- Core competencies for this role: ${roleFocus.join(', ')}
- Resume skills matching this role: ${roleRelevantSkills.join(', ') || 'none confidently matched'}
- Projects: ${JSON.stringify(resume.projects)}
- Work experience: ${resume.workExperience.join('; ') || 'not extracted'}
- Internships: ${resume.internships.join('; ') || 'not extracted'}
- Certifications: ${resume.certifications.join('; ') || 'not extracted'}
- Education: ${resume.education.join('; ') || 'not extracted'}
- Specializations: ${resume.areasOfSpecialization.join(', ') || 'not extracted'}
- Resume summary: ${resume.summary || 'not extracted'}

Create exactly ${QUESTION_COUNT} genuinely distinct questions. Category counts: ${categories}.
Every job-role category question must explicitly mention the selected role text exactly as supplied: "${jobTitle}".
Adjust project questions only if no project evidence is supplied; do not make up project names or implementation details.
Questions about projects must name a supplied project and ask only about its documented technologies/contributions. If the resume has project names but no details, ask the candidate to explain details instead of asserting them. When a project implementation detail is not documented, phrase it neutrally (for example, "if applicable, how did you...") and do not assume it was built.
For project questions, set relatedSkill to an explicitly listed technology for that project; if none is listed, use an empty string.
Expected key points and ideal answers must not claim undocumented project features, architecture, fields, optimizations, authentication, deployment, or personal contributions. Describe what a strong candidate could explain, not facts about what this candidate actually implemented.
Keep all questions aligned with both the selected role and the candidate's actual skills. Prioritize overlap between role competencies and resume skills; when there is no overlap, ask role fundamentals without claiming the candidate has used those tools. For a fresher, test fundamentals and their documented learning/projects; do not impose senior system-design expectations. For experienced candidates, scale depth to experience.
Vary topics and question intents. Prefer weak topics from previous graded interviews when supplied, without making the whole interview remedial: ${weakTopics.join(', ') || 'none recorded'}.
Avoid identical or semantically similar prior questions (question followed by category/topic): ${JSON.stringify(priorQuestions.slice(0, 60))}.
Every item must include category, topic, difficulty, relatedSkill, questionType, expectedKeyPoints (2-4), and idealAnswer. For MCQ, include exactly four options and a valid zero-based correctAnswer. For open-ended, options must be empty and correctAnswer must be null.
${correctiveFeedback ? `Corrective validation feedback from the previous attempt: ${correctiveFeedback}` : ''}
Return only JSON matching the supplied schema.`;
}

function createResponseSchema(sessionType) {
  const properties = {
    questionId: { type: 'string' },
    question: { type: 'string' },
    category: { type: 'string', enum: CATEGORY_DISTRIBUTION.map(([category]) => category) },
    topic: { type: 'string' },
    difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
    relatedSkill: { type: 'string' },
    questionType: { type: 'string', enum: [sessionType === 'mcq' ? 'mcq' : 'open-ended'] },
    expectedKeyPoints: { type: 'array', items: { type: 'string' } },
    idealAnswer: { type: 'string' },
  };
  if (sessionType === 'mcq') {
    properties.options = { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 };
    properties.correctAnswer = { type: 'integer' };
  }
  return {
    type: 'array',
    minItems: QUESTION_COUNT,
    maxItems: QUESTION_COUNT,
    items: { type: 'object', properties, required: Object.keys(properties) },
  };
}

function validateQuestionSet(questions, { resume, jobTitle, difficulty, sessionType, history }) {
  if (!Array.isArray(questions) || questions.length !== QUESTION_COUNT) return 'Expected exactly 15 questions.';
  const plan = buildQuestionPlan(resume, sessionType);
  const expectedCounts = new Map(plan.map(({ category, count }) => [category, count]));
  const actualCounts = new Map();
  const seen = [];
  const topics = new Set();
  const knownSkills = [...resume.skills, ...resume.programmingLanguages, ...resume.frameworks, ...resume.databases, ...resume.tools];

  for (const [index, item] of questions.entries()) {
    if (!item || typeof item.question !== 'string' || item.question.trim().length < 15) return `Question ${index + 1} is missing or too short.`;
    if (!expectedCounts.has(item.category)) return `Question ${index + 1} uses an unsupported category.`;
    actualCounts.set(item.category, (actualCounts.get(item.category) || 0) + 1);
    if (typeof item.topic !== 'string' || !item.topic.trim()) return `Question ${index + 1} has no topic.`;
    topics.add(normalizeText(item.topic));
    if (!['easy', 'medium', 'hard'].includes(item.difficulty) || item.difficulty !== difficulty) return `Question ${index + 1} does not match the selected difficulty.`;
    if (typeof item.relatedSkill !== 'string') return `Question ${index + 1} has no related skill.`;
    if (!Array.isArray(item.expectedKeyPoints) || item.expectedKeyPoints.length < 2 || item.expectedKeyPoints.length > 4) return `Question ${index + 1} must have 2-4 expected key points.`;
    if (typeof item.idealAnswer !== 'string' || !item.idealAnswer.trim()) return `Question ${index + 1} has no ideal answer.`;
    if (item.category === 'project' && resume.projects.length) {
      const referencedProject = resume.projects.find((project) =>
        project.name && normalizeText(item.question).includes(normalizeText(project.name))
      );
      if (!referencedProject) return `Question ${index + 1} is not grounded in a listed resume project.`;
      if (referencedProject.technologies.length) {
        const projectTechnologyTokens = new Set(referencedProject.technologies.flatMap((technology) => normalizeText(technology).split(' ')));
        const relatedSkillTokens = normalizeText(item.relatedSkill).split(' ')
          .filter((token) => token.length > 2 && !SIMILARITY_STOP_WORDS.has(token));
        const hasUnsupportedSkill = !relatedSkillTokens.length ||
          relatedSkillTokens.some((token) => !projectTechnologyTokens.has(token));
        const mentionsProjectTechnology = referencedProject.technologies.some((technology) =>
          normalizeText(item.question).includes(normalizeText(technology))
        );
        if (hasUnsupportedSkill || !mentionsProjectTechnology) {
          return `Question ${index + 1} references unsupported project evidence (relatedSkill: "${item.relatedSkill}").`;
        }
      } else if (item.relatedSkill) {
        return `Question ${index + 1} assumes a project technology that the resume does not document.`;
      }
    }
    if (item.category === 'resume-technical' && knownSkills.length) {
      const referencesSkill = knownSkills.some((skill) =>
        normalizeText(item.relatedSkill) === normalizeText(skill) &&
        normalizeText(item.question).includes(normalizeText(skill))
      );
      if (!referencesSkill) return `Question ${index + 1} is not grounded in an extracted resume skill.`;
    }
    if (item.category === 'job-role' && !normalizeText(item.question).includes(normalizeText(jobTitle))) {
      return `Question ${index + 1} does not reference the selected job role.`;
    }
    if (sessionType === 'mcq') {
      if (item.questionType !== 'mcq' || !Array.isArray(item.options) || item.options.length !== 4 ||
          !Number.isInteger(item.correctAnswer) || item.correctAnswer < 0 || item.correctAnswer > 3) {
        return `Question ${index + 1} has an invalid MCQ answer shape.`;
      }
    } else if (item.questionType !== 'open-ended') {
      return `Question ${index + 1} has an invalid open-ended answer shape.`;
    }

    if (isQuestionTooSimilar(item.question, [...history.map((entry) => entry.question), ...seen])) {
      return `Question ${index + 1} is too similar to a prior or current question.`;
    }
    seen.push(item.question);
  }

  for (const [category, count] of expectedCounts) {
    if ((actualCounts.get(category) || 0) !== count) return `Category ${category} must contain ${count} questions.`;
  }
  if (topics.size < 8) return 'Questions must cover at least eight distinct topics.';
  return null;
}

export function getWeakTopics(sessions = []) {
  const topics = new Map();
  for (const session of sessions) {
    const weakTopics = session.evaluationResult?.performanceAnalysis?.weakTopics || [];
    for (const weak of weakTopics) {
      if (weak?.topic) topics.set(weak.topic, (topics.get(weak.topic) || 0) + 1);
    }
  }
  return [...topics.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([topic]) => topic);
}

export async function generatePersonalizedQuestions({
  resume: resumeInput,
  jobTitle,
  experienceLevel,
  difficulty = 'medium',
  sessionType = 'ai-mock',
  history = [],
  weakTopics = [],
  generate = generateJSON,
  maxAttempts = MAX_CORRECTIVE_ATTEMPTS,
}) {
  if (!isGeminiConfigured && generate === generateJSON) {
    throw new Error('AI question generation is unavailable because Gemini is not configured. Please try again later.');
  }

  const resume = normalizeResumeData(resumeInput);
  const plan = buildQuestionPlan(resume, sessionType);
  const targetCount = plan.reduce((total, item) => total + item.count, 0);
  if (targetCount !== QUESTION_COUNT) throw new Error('Question category configuration must total 15.');

  let correctiveFeedback = '';
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const schema = createResponseSchema(sessionType);
      const questions = await generate({
        prompt: buildQuestionPrompt({ resume, jobTitle, experienceLevel, difficulty, sessionType, history, weakTopics, correctiveFeedback }),
        responseSchema: schema,
        context: `${sessionType} question generation`,
      });
      const validationError = validateQuestionSet(questions, { resume, jobTitle, difficulty, sessionType, history });
      if (validationError) throw new Error(validationError);

      return questions.map((question, index) => ({
        ...question,
        questionId: String(index + 1),
        id: index + 1,
        type: question.questionType,
        choices: question.options || [],
        correctAnswer: question.questionType === 'mcq' ? question.correctAnswer : null,
      }));
    } catch (error) {
      lastError = error;
      correctiveFeedback = error.message || 'The previous response was invalid.';
    }
  }
  throw new Error(`Could not generate a valid personalized interview after ${maxAttempts} attempts. ${lastError?.message || ''}`.trim());
}

export async function generateQuestionsForUser({ userId, jobTitle, experienceLevel, difficulty = 'medium', sessionType = 'ai-mock' }) {
  const [resume, sessions] = await Promise.all([
    Resume.findOne({ userId }).sort({ createdAt: -1 }).select('rawText parsedData').lean(),
    InterviewSession.find({ userId })
      .sort({ createdAt: -1 })
      .limit(HISTORY_SESSION_LIMIT)
      .select('questions.question questions.topic questions.category evaluationResult.performanceAnalysis.weakTopics')
      .lean(),
  ]);
  const history = sessions.flatMap((session) => (session.questions || []).map((question) => ({
    question: question.question,
    topic: question.topic || '',
    category: question.category || '',
  })));
  const generated = await generatePersonalizedQuestions({
    resume,
    jobTitle,
    experienceLevel,
    difficulty,
    sessionType,
    history,
    weakTopics: getWeakTopics(sessions),
  });
  return { questions: generated, resume };
}
