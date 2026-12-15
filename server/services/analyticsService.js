/**
 * analyticsService.js
 *
 * Server-side aggregation pipeline for dashboard analytics.
 * Replaces client-side useMemo calculations with a single efficient DB query.
 *
 * Returns:
 *   totalSessions      — count of all sessions for the user
 *   completedSessions  — count with status 'graded' or 'submitted'
 *   avgScore           — average overallScore across graded sessions
 *   bestScore          — highest overallScore
 *   streak             — consecutive days with ≥1 session up to today
 *   scoreOverTime      — [{ date, score, jobTitle }] newest-first, capped at 50
 *   categoryStats      — [{ type, avgScore, count }] by question type from evaluations
 */

import mongoose        from 'mongoose';
import InterviewSession from '../models/InterviewSession.js';
import { childLogger } from '../utils/logger.js';

const log = childLogger('analyticsService');

export async function getDashboardAnalytics(userId) {
  const userObjectId = new mongoose.Types.ObjectId(userId);

  /* ── Pipeline 1: core metrics + scoreOverTime ─────────────────────────── */
  const [metricResult] = await InterviewSession.aggregate([
    // Stage 1: filter to this user only — hits { userId, createdAt } compound index
    { $match: { userId: userObjectId } },

    // Stage 2: sort ascending for streak calculation, descending for display
    { $sort: { createdAt: 1 } },

    // Stage 3: compute all scalar metrics in a single $group pass
    {
      $group: {
        _id: null,
        totalSessions:     { $sum: 1 },
        completedSessions: {
          $sum: {
            $cond: [
              { $in: ['$status', ['graded', 'submitted']] },
              1, 0,
            ],
          },
        },
        // Collect scores for avg/best — only from graded sessions with a valid score
        scores: {
          $push: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'graded'] },
                  { $isNumber: '$evaluationResult.overallScore' },
                ],
              },
              '$evaluationResult.overallScore',
              '$$REMOVE',
            ],
          },
        },
        // Collect dates (YYYY-MM-DD strings) for streak
        sessionDates: {
          $addToSet: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          },
        },
        // Collect {date, score, jobTitle} for score-over-time chart
        scoreTimeline: {
          $push: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'graded'] },
                  { $isNumber: '$evaluationResult.overallScore' },
                ],
              },
              {
                date:     { $dateToString: { format: '%d %b', date: '$createdAt' } },
                score:    '$evaluationResult.overallScore',
                jobTitle: '$jobTitle',
              },
              '$$REMOVE',
            ],
          },
        },
      },
    },

    // Stage 4: derive avgScore, bestScore, and reverse scoreTimeline for display
    {
      $project: {
        _id: 0,
        totalSessions: 1,
        completedSessions: 1,
        sessionDates: 1,
        // avgScore: null if no scores, else rounded to 1 dp
        avgScore: {
          $cond: [
            { $gt: [{ $size: '$scores' }, 0] },
            {
              $round: [
                { $avg: '$scores' },
                1,
              ],
            },
            null,
          ],
        },
        bestScore: {
          $cond: [
            { $gt: [{ $size: '$scores' }, 0] },
            { $max: '$scores' },
            null,
          ],
        },
        // Newest 50 entries for the chart
        scoreOverTime: {
          $slice: [
            { $reverseArray: '$scoreTimeline' },
            50,
          ],
        },
      },
    },
  ]).allowDiskUse(false);

  /* ── Pipeline 2: category stats ───────────────────────────────────────── */
  // We only need the evaluations sub-array, not the full questions array.
  // Using $unwind on evaluationResult.evaluations to process per-question scores.
  // The question type is stored on each evaluation as evaluationSource field —
  // but since MCQ sessions store type in questions[], we keep a separate simpler
  // approach: group by sessionType for now, covering mcq vs ai-mock.
  const categoryRows = await InterviewSession.aggregate([
    {
      $match: {
        userId:  userObjectId,
        status:  'graded',
        'evaluationResult.evaluations': { $exists: true, $not: { $size: 0 } },
      },
    },
    // Project only what we need — no questions[], no userAnswers[]
    {
      $project: {
        sessionType:  1,
        evaluations:  '$evaluationResult.evaluations',
      },
    },
    // Unwind evaluations so each question score is its own document
    { $unwind: '$evaluations' },
    // Group by sessionType to get avg score per category
    {
      $group: {
        _id:      '$sessionType',
        avgScore: { $avg: '$evaluations.score' },
        count:    { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        type:     { $ifNull: ['$_id', 'unknown'] },
        avgScore: { $round: ['$avgScore', 1] },
        count:    1,
      },
    },
    { $sort: { count: -1 } },
  ]).allowDiskUse(false);

  const questionSessions = await InterviewSession.find({ userId: userObjectId })
    .sort({ createdAt: -1 })
    .limit(100)
    .select('jobTitle createdAt status questions.id questions.question questions.topic questions.category evaluationResult.evaluations.questionId evaluationResult.evaluations.score evaluationResult.performanceAnalysis.weakTopics')
    .lean();

  const topicBuckets = new Map();
  const weakTopicBuckets = new Map();
  const questionHistory = [];
  for (const session of questionSessions) {
    const scores = new Map((session.evaluationResult?.evaluations || []).map((evaluation) => [
      String(evaluation.questionId),
      Number(evaluation.score),
    ]));
    for (const question of session.questions || []) {
      const topic = question.topic || question.relatedSkill || question.category;
      if (topic) {
        const bucket = topicBuckets.get(topic) || { topic, count: 0, scoreTotal: 0, scoredCount: 0 };
        bucket.count += 1;
        const score = scores.get(String(question.id));
        if (Number.isFinite(score)) {
          bucket.scoreTotal += score;
          bucket.scoredCount += 1;
        }
        topicBuckets.set(topic, bucket);
      }
      if (question.question) {
        questionHistory.push({
          question: question.question,
          topic: topic || '',
          category: question.category || '',
          jobTitle: session.jobTitle,
          createdAt: session.createdAt,
          status: session.status,
        });
      }
    }

    for (const weak of session.evaluationResult?.performanceAnalysis?.weakTopics || []) {
      if (!weak?.topic) continue;
      const bucket = weakTopicBuckets.get(weak.topic) || { topic: weak.topic, count: 0 };
      bucket.count += 1;
      weakTopicBuckets.set(weak.topic, bucket);
    }
  }

  const topicStats = [...topicBuckets.values()]
    .map((item) => ({
      topic: item.topic,
      count: item.count,
      avgScore: item.scoredCount ? Number((item.scoreTotal / item.scoredCount).toFixed(1)) : null,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  const weakTopics = [...weakTopicBuckets.values()].sort((a, b) => b.count - a.count).slice(0, 8);

  /* ── Streak calculation ───────────────────────────────────────────────── */
  // Done in JS after the aggregation since it requires iterating backwards from today.
  // The sessionDates Set from pipeline 1 makes this O(streak_length).
  let streak = 0;
  if (metricResult?.sessionDates?.length) {
    const days = new Set(metricResult.sessionDates);
    const today = new Date();
    const cursor = new Date(today.toDateString()); // midnight local
    while (true) {
      const key = cursor.toLocaleDateString('en-CA'); // YYYY-MM-DD
      if (!days.has(key)) break;
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  /* ── Build response — empty-safe defaults ─────────────────────────────── */
  if (!metricResult) {
    log.debug({ userId }, 'No sessions found for analytics');
    return {
      totalSessions:     0,
      completedSessions: 0,
      avgScore:          null,
      bestScore:         null,
      streak:            0,
      scoreOverTime:     [],
      categoryStats:     [],
      topicStats:        [],
      weakTopics:        [],
      questionHistory:   [],
    };
  }

  log.debug(
    { userId, totalSessions: metricResult.totalSessions, streak },
    'Analytics computed'
  );

  return {
    totalSessions:     metricResult.totalSessions,
    completedSessions: metricResult.completedSessions,
    avgScore:          metricResult.avgScore,
    bestScore:         metricResult.bestScore,
    streak,
    scoreOverTime:     metricResult.scoreOverTime,
    categoryStats:     categoryRows,
    topicStats,
    weakTopics,
    questionHistory: questionHistory.slice(0, 20),
  };
}
