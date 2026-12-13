import InterviewSession from '../models/InterviewSession.js';
import LearningRoadmap from '../models/LearningRoadmap.js';
import { generateJSON } from './geminiClient.js';

const TASK_CATEGORIES = [
  'Frontend',
  'Backend',
  'Database',
  'Authentication',
  'System Design',
  'Problem Solving',
  'Communication',
  'General Technical',
];

function normalizeTopic(topic) {
  return String(topic || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function collectTopics(sessions) {
  const topics = new Map();
  for (const session of sessions) {
    const analysis = session.evaluationResult?.performanceAnalysis || {};
    for (const [key, signal] of [['weakTopics', 'weak'], ['strongTopics', 'strong']]) {
      for (const insight of analysis[key] || []) {
        if (!insight?.topic?.trim()) continue;
        const normalized = normalizeTopic(insight.topic);
        if (!normalized) continue;
        let item = topics.get(normalized);
        if (!item) {
          item = {
            topic: insight.topic.trim(),
            rationale: insight.rationale?.trim() || 'Identified in interview performance analysis.',
            sessionCount: 0,
            weakCount: 0,
            strongCount: 0,
            weakSessionIds: [],
            strongSessionIds: [],
            latestSignal: signal,
          };
          topics.set(normalized, item);
        }
        item[signal === 'weak' ? 'weakCount' : 'strongCount'] += 1;
        const sourceIds = signal === 'weak' ? item.weakSessionIds : item.strongSessionIds;
        if (!sourceIds.some((id) => String(id) === String(session._id))) {
          sourceIds.push(session._id);
        }
      }
    }
  }
  return topics;
}

export function buildRoadmapSignals(sessions) {
  const topics = collectTopics(sessions);
  const weakTopics = [];
  const strongTopics = [];

  for (const item of topics.values()) {
    if (item.latestSignal === 'weak') {
      weakTopics.push({
        topic: item.topic,
        rationale: item.rationale,
        sessionCount: item.weakSessionIds.length,
        sourceSessionIds: item.weakSessionIds,
      });
    } else {
      strongTopics.push({
        topic: item.topic,
        rationale: item.rationale,
        sessionCount: item.strongSessionIds.length,
        sourceSessionIds: item.strongSessionIds,
      });
    }
  }

  weakTopics.sort((a, b) => b.weakCount - a.weakCount);
  strongTopics.sort((a, b) => b.strongCount - a.strongCount);
  return { weakTopics, strongTopics };
}

function taskResponseSchema() {
  return {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      tasks: {
        type: 'array',
        minItems: 7,
        maxItems: 7,
        items: {
          type: 'object',
          properties: {
            day: { type: 'integer' },
            title: { type: 'string' },
            description: { type: 'string' },
            topic: { type: 'string' },
            category: { type: 'string', enum: TASK_CATEGORIES },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            estimatedMinutes: { type: 'integer' },
            objectives: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'string' } },
          },
          required: ['day', 'title', 'description', 'topic', 'category', 'difficulty', 'estimatedMinutes', 'objectives'],
        },
      },
    },
    required: ['summary', 'tasks'],
  };
}

export function createRoadmapValidator(weakTopics) {
  const validTopics = new Set(weakTopics.map((item) => normalizeTopic(item.topic)));
  return (result) => {
    if (!result || typeof result.summary !== 'string' || !result.summary.trim()) return false;
    if (!Array.isArray(result.tasks) || result.tasks.length !== 7) return false;
    const days = new Set();
    for (const task of result.tasks) {
      if (!task || !Number.isInteger(task.day) || task.day < 1 || task.day > 7 || days.has(task.day)) return false;
      days.add(task.day);
      if (!validTopics.has(normalizeTopic(task.topic))) return false;
      if (!TASK_CATEGORIES.includes(task.category) || !['easy', 'medium', 'hard'].includes(task.difficulty)) return false;
      if (!Number.isInteger(task.estimatedMinutes) || task.estimatedMinutes < 10 || task.estimatedMinutes > 240) return false;
      if (typeof task.title !== 'string' || !task.title.trim() || typeof task.description !== 'string' || !task.description.trim()) return false;
      if (!Array.isArray(task.objectives) || task.objectives.length < 2 || task.objectives.length > 4 ||
        task.objectives.some((objective) => typeof objective !== 'string' || !objective.trim())) return false;
    }
    return days.size === 7;
  };
}

async function generateTasks({ jobTitle, experienceLevel, weakTopics, strongTopics }) {
  const prompt = `Create a seven-day personalized learning roadmap for the role "${jobTitle}" at "${experienceLevel || 'unspecified'}" level.

Use the role to tailor examples and the sequence. Every task must directly address one of the evidence-backed weak topics below. Use the exact topic string for each task's topic field. Do not introduce a new topic, generic study activity, or unrelated recommendation. Strong topics are context only; do not assign tasks to them. The tasks must be specific, actionable learning exercises with measurable objectives.

Evidence-backed weak topics:
${JSON.stringify(weakTopics.map(({ topic, rationale, sessionCount }) => ({ topic, rationale, observedInInterviews: sessionCount })))}

Demonstrated strong topics:
${JSON.stringify(strongTopics.map(({ topic, rationale }) => ({ topic, rationale })))}

Return exactly one task for each day from 1 through 7. Assign realistic difficulty (easy, medium, hard) and an estimated duration in minutes from 10 to 240. Objectives must describe what the learner should be able to do after the task. Avoid repeating the same exercise; build from fundamentals toward applied practice. Return valid JSON only.`;

  return generateJSON({
    prompt,
    responseSchema: taskResponseSchema(),
    context: 'Personalized learning roadmap',
    validate: createRoadmapValidator(weakTopics),
  });
}

function serializeRoadmap(roadmap) {
  if (!roadmap) return null;
  const result = roadmap.toObject ? roadmap.toObject() : roadmap;
  const completedTasks = result.tasks.filter((task) => task.completed).length;
  return {
    ...result,
    progressPercent: result.tasks.length ? Math.round((completedTasks / result.tasks.length) * 100) : 0,
    completedTasks,
    totalTasks: result.tasks.length,
  };
}

function carryCompletions(tasks, existingTasks, weakTopics) {
  const completed = new Set(existingTasks
    .filter((task) => task.completed)
    .map((task) => `${normalizeTopic(task.topic)}:${normalizeTopic(task.title)}`));
  return tasks.map((task) => ({
    ...task,
    completed: completed.has(`${normalizeTopic(task.topic)}:${normalizeTopic(task.title)}`),
    completedAt: completed.has(`${normalizeTopic(task.topic)}:${normalizeTopic(task.title)}`)
      ? existingTasks.find((previous) =>
        previous.completed &&
        normalizeTopic(previous.topic) === normalizeTopic(task.topic) &&
        normalizeTopic(previous.title) === normalizeTopic(task.title)
      )?.completedAt || null
      : null,
    sourceSessionIds: weakTopics.find((item) => normalizeTopic(item.topic) === normalizeTopic(task.topic))?.sourceSessionIds || [],
  }));
}

async function saveRoadmap({ userId, latestSession, weakTopics, strongTopics, existing, generated }) {
  const priorTasks = existing && normalizeTopic(existing.jobTitle) === normalizeTopic(latestSession.jobTitle)
    ? existing.tasks
    : [];
  const tasks = generated
    ? carryCompletions(generated.tasks, priorTasks, weakTopics)
    : [];

  const roadmap = existing || new LearningRoadmap({ userId });
  roadmap.jobTitle = latestSession.jobTitle;
  roadmap.experienceLevel = latestSession.experienceLevel || '';
  roadmap.summary = generated?.summary || (
    weakTopics.length
      ? 'Study tasks are based on the weak topics identified in your interview results.'
      : 'Your recent interview results show these strengths and no currently identified weak topics to study.'
  );
  roadmap.weakTopics = weakTopics;
  roadmap.strongTopics = strongTopics;
  roadmap.tasks = tasks;
  roadmap.lastAnalyzedSessionId = latestSession._id;
  roadmap.generatedAt = new Date();
  await roadmap.save();
  return serializeRoadmap(roadmap);
}

export async function getLearningRoadmap(userId, { forceRegenerate = false } = {}) {
  const sessions = await InterviewSession.find({ userId, status: 'graded' })
    .select('_id jobTitle experienceLevel createdAt evaluationResult.performanceAnalysis')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  if (!sessions.length) {
    return { roadmap: null, hasInterviewData: false };
  }

  const latestSession = sessions[0];
  const roleKey = normalizeTopic(latestSession.jobTitle);
  const roleSessions = sessions.filter((session) => normalizeTopic(session.jobTitle) === roleKey);
  const { weakTopics, strongTopics } = buildRoadmapSignals(roleSessions);
  const existing = await LearningRoadmap.findOne({ userId });

  if (!forceRegenerate && existing &&
    String(existing.lastAnalyzedSessionId) === String(latestSession._id)) {
    return { roadmap: serializeRoadmap(existing), hasInterviewData: true };
  }

  if (!weakTopics.length) {
    if (strongTopics.length || existing) {
      const roadmap = await saveRoadmap({
        userId, latestSession, weakTopics, strongTopics, existing, generated: null,
      });
      return { roadmap, hasInterviewData: true };
    }
    return { roadmap: null, hasInterviewData: true };
  }

  const generated = await generateTasks({
    jobTitle: latestSession.jobTitle,
    experienceLevel: latestSession.experienceLevel,
    weakTopics,
    strongTopics,
  });
  const roadmap = await saveRoadmap({
    userId, latestSession, weakTopics, strongTopics, existing, generated,
  });
  return { roadmap, hasInterviewData: true };
}

export function getRoadmapProgress(roadmap) {
  return serializeRoadmap(roadmap);
}
