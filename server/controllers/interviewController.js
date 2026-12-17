import InterviewSession from '../models/InterviewSession.js';
import { isGeminiConfigured, GEMINI_MODEL } from '../services/geminiClient.js';
import { generateQuestionsForUser } from '../services/ai/questionGenerationService.js';
import { generateInterviewerTurn } from '../services/ai/interviewConversationService.js';
import { evaluateAllOpenEndedAnswers } from '../services/interviewEvaluationService.js';
import { analyzeInterviewPerformance, unavailablePerformanceAnalysis } from '../services/performanceAnalysisService.js';
import { getDashboardAnalytics } from '../services/analyticsService.js';

// Log AI status at startup so it is immediately visible in server logs
console.log(`[interviewController] Gemini configured: ${isGeminiConfigured} | model: ${GEMINI_MODEL}`);

/**
 * sanitizeQuestionsForClient
 *
 * Strips correctAnswer and expectedKeyPoints from every question before
 * sending to the browser during an ACTIVE (not yet submitted) session.
 * This is the single source of truth for what the client is allowed to see.
 *
 * Safe fields returned:  question text and display metadata
 * Hidden fields:         correctAnswer, expectedKeyPoints, interviewerResponse
 */
function sanitizeQuestionsForClient(questions = []) {
  return questions.map(({ id, questionId, type, question, choices, options, category, topic, difficulty, relatedSkill, questionType, isFollowUp, parentQuestionId }) => ({
    id,
    questionId,
    type,
    question,
    choices: Array.isArray(choices) ? choices : (Array.isArray(options) ? options : []),
    category,
    topic,
    difficulty,
    relatedSkill,
    questionType,
    isFollowUp: Boolean(isFollowUp),
    parentQuestionId: parentQuestionId ?? null,
    // correctAnswer  — intentionally omitted
    // expectedKeyPoints — intentionally omitted
  }));
}

export const generateInterview = async (req, res) => {
  try {
    const { jobTitle, experienceLevel, difficulty = 'medium' } = req.body || {};
    if (!jobTitle) return res.status(400).json({ message: 'jobTitle is required' });

    const userId = req.user?.id;
    const { questions } = await generateQuestionsForUser({
      userId,
      jobTitle,
      experienceLevel,
      difficulty,
      sessionType: 'mcq',
    });

    const sessionDoc = await InterviewSession.create({
      userId,
      jobTitle,
      experienceLevel,
      difficulty,
      sessionType: 'mcq',
      questions,
      timerSeconds: 900,
    });

    // Strip correctAnswer before sending to client — answers are computed server-side on submit
    return res.status(201).json({
      sessionId: sessionDoc._id,
      questions: sanitizeQuestionsForClient(sessionDoc.questions),
      timerSeconds: sessionDoc.timerSeconds,
    });
  } catch (error) {
    console.error('Failed to generate interview session', error);
    return res.status(503).json({ message: 'We could not generate a valid personalized interview right now. Please try again.' });
  }
};

export const getInterviewSession = async (req, res) => {
  try {
    // req.interviewSession is pre-loaded and ownership-verified by sessionOwnership middleware
    const session = req.interviewSession
      ? req.interviewSession.toObject()
      : await InterviewSession.findById(req.params.id).lean();

    if (!session) return res.status(404).json({ message: 'Interview session not found' });

    const isGraded = session.status === 'graded' || session.status === 'submitted';

    // For active sessions: strip correctAnswer and expectedKeyPoints from every question.
    // For graded sessions: return full data so the results page can render correct answers.
    const safeQuestions = isGraded
      ? session.questions
      : sanitizeQuestionsForClient(session.questions);

    return res.json({
      session: {
        ...session,
        questions: safeQuestions,
      },
      evaluationResult: isGraded ? (session.evaluationResult || null) : null,
    });
  } catch (error) {
    console.error('Failed to fetch interview session', error);
    return res.status(500).json({ message: 'Failed to fetch interview session' });
  }
};

export const submitInterviewSession = async (req, res) => {
  try {
    const userId = req.user?.id;
    const { userAnswers } = req.body || {};

    if (!Array.isArray(userAnswers)) {
      return res.status(400).json({ message: 'userAnswers must be an array' });
    }

    // Session already loaded and ownership-verified by sessionOwnership middleware
    const session = req.interviewSession;

    // Prevent re-submission of an already graded session
    if (session.status === 'graded' || session.status === 'submitted') {
      return res.status(409).json({ message: 'This session has already been submitted and graded' });
    }

    const questions = session.questions || [];
    session.userAnswers = userAnswers.map((a) => {
      const question = questions.find((q) => String(q.id ?? q._id) === String(a.questionId ?? a.id ?? '')) || {};
      const selectedIndex = typeof a.selectedIndex === 'number' ? a.selectedIndex : null;
      return {
        questionId: a.questionId ?? a.id ?? null,
        selectedIndex,
        selectedAnswer: Array.isArray(question.choices) && selectedIndex !== null && question.choices[selectedIndex] ? question.choices[selectedIndex] : '',
      };
    });

    const evaluations = questions.map((question) => {
      const answer = session.userAnswers.find((a) => String(a.questionId) === String(question.id ?? question._id ?? '')) || {};
      const isCorrect = typeof answer.selectedIndex === 'number' && answer.selectedIndex === question.correctAnswer;
      const correctChoiceText = Array.isArray(question.choices) ? question.choices[question.correctAnswer] : '';
      const keyPoints = (question.expectedKeyPoints || []).filter((kp) => kp && !kp.startsWith('Correct answer:'));

      // Build a meaningful ideal answer from the correct choice + key points
      const idealAnswer = [
        `The correct answer is: "${correctChoiceText}".`,
        keyPoints.length ? `Key points: ${keyPoints.join(' ')}` : null,
        `This question tests role-based understanding for ${session.jobTitle || 'the target role'}. Selecting the right answer demonstrates awareness of professional best practices relevant to the position.`,
      ].filter(Boolean).join('\n\n');

      return {
        questionId: question.id ?? question._id ?? null,
        score: isCorrect ? 10 : 0,
        correctAnswer: correctChoiceText,
        selectedAnswer: answer.selectedAnswer || '',
        isCorrect,
        idealAnswer,
        strengths: isCorrect ? ['Correct selection for the role-appropriate question.'] : [],
        improvements: isCorrect ? [] : [`The correct answer was "${correctChoiceText}". Review the correct role-based concept and try to eliminate distractors next time.`],
      };
    });

    const totalCorrect = evaluations.filter((item) => item.isCorrect).length;
    const totalQuestions = evaluations.length;
    const overallScore = totalQuestions > 0 ? Number(((totalCorrect / totalQuestions) * 10).toFixed(1)) : 0;

    session.evaluationResult = {
      overallScore,
      overallSummary: `You answered ${totalCorrect} out of ${totalQuestions} questions correctly, scoring ${overallScore}/10. ${
        overallScore >= 8 ? 'Excellent performance — you demonstrated strong role-based knowledge.' :
        overallScore >= 5 ? 'Good effort — review the questions you missed to strengthen your understanding.' :
        'Keep practicing — focus on the areas for improvement highlighted in each question below.'
      }`,
      evaluations,
    };

    try {
      session.evaluationResult.performanceAnalysis = await analyzeInterviewPerformance({
        questions,
        userAnswers: session.userAnswers,
        evaluations,
        jobTitle: session.jobTitle,
        experienceLevel: session.experienceLevel,
        sessionType: session.sessionType,
      });
    } catch (analysisError) {
      console.error('[interviewController] MCQ performance analysis failed:', analysisError.message);
      session.evaluationResult.performanceAnalysis = unavailablePerformanceAnalysis({
        sessionType: session.sessionType,
        questions,
        userAnswers: session.userAnswers,
        evaluations,
        reason: 'Objective scores were saved, but Gemini could not generate personalized insights.',
      });
    }

    session.status = 'graded';

    await session.save();

    return res.json({ message: 'Interview submitted', sessionId: session._id, evaluationResult: session.evaluationResult });
  } catch (error) {
    console.error('Failed to submit interview session', error);
    return res.status(500).json({ message: 'Failed to submit interview session' });
  }
};

export const evaluateInterviewSession = async (req, res) => {
  try {
    const session = req.interviewSession
      ? req.interviewSession.toObject()
      : await InterviewSession.findById(req.params.sessionId).lean();

    if (!session) return res.status(404).json({ message: 'Interview session not found' });

    if (!isGeminiConfigured) {
      return res.status(501).json({ message: 'Gemini API key not configured on the server.' });
    }

    // Use the structured evaluation service — not a raw prompt blob
    let result;
    try {
      result = await evaluateAllOpenEndedAnswers({
        questions:       session.questions   || [],
        userAnswers:     session.userAnswers || [],
        jobTitle:        session.jobTitle,
        experienceLevel: session.experienceLevel,
      });
    } catch (err) {
      console.error('[interviewController] evaluateInterviewSession failed:', err.message);
      return res.status(500).json({ message: 'AI evaluation failed. Please try again later.' });
    }

    const sessionDoc = req.interviewSession ?? await InterviewSession.findById(req.params.sessionId);
    if (!sessionDoc) return res.status(404).json({ message: 'Interview session not found' });
    sessionDoc.evaluationResult = result;
    sessionDoc.evaluationResult.performanceAnalysis = await analyzeInterviewPerformance({
      questions: session.questions || [],
      userAnswers: session.userAnswers || [],
      evaluations: result.evaluations || [],
      jobTitle: session.jobTitle,
      experienceLevel: session.experienceLevel,
      sessionType: session.sessionType,
    });
    sessionDoc.status = 'graded';
    await sessionDoc.save();

    return res.json({ message: 'Evaluation saved', evaluationResult: sessionDoc.evaluationResult });
  } catch (error) {
    console.error('Failed to evaluate interview session:', error);
    return res.status(500).json({ message: 'Failed to evaluate interview session' });
  }
};

export const getInterviewHistory = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const page  = Math.max(1, parseInt(req.query.page,  10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const skip  = (page - 1) * limit;

    const filter = { userId };

    const [sessions, total] = await Promise.all([
      InterviewSession.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('_id jobTitle createdAt status evaluationResult difficulty sessionType')
        .lean(),
      InterviewSession.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      sessions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNext:    page * limit < total,
        hasPrev:    page > 1,
      },
    });
  } catch (error) {
    console.error('Failed to fetch interview history', error);
    return res.status(500).json({ message: 'Failed to fetch interview history' });
  }
};

// ─── AI MOCK INTERVIEW ───────────────────────────────────────────────────────

export const generateAIMockInterview = async (req, res) => {
  try {
    const { jobTitle, experienceLevel, difficulty = 'medium' } = req.body || {};
    if (!jobTitle) return res.status(400).json({ message: 'jobTitle is required' });

    const userId = req.user?.id;
    const { questions } = await generateQuestionsForUser({
      userId,
      jobTitle,
      experienceLevel,
      difficulty,
      sessionType: 'ai-mock',
    });

    const sessionDoc = await InterviewSession.create({
      userId,
      jobTitle,
      experienceLevel,
      difficulty,
      sessionType: 'ai-mock',
      questions,
      timerSeconds: 1800,
    });

    // Strip expectedKeyPoints from active AI mock session response
    return res.status(201).json({
      sessionId: sessionDoc._id,
      questions: sanitizeQuestionsForClient(sessionDoc.questions),
      timerSeconds: sessionDoc.timerSeconds,
    });
  } catch (error) {
    console.error('Failed to generate AI mock interview', error);
    return res.status(503).json({ message: 'We could not generate a valid personalized interview right now. Please try again.' });
  }
};

export const answerAIMockTurn = async (req, res) => {
  try {
    const session = req.interviewSession;
    const { questionId, answerText } = req.body;

    if (session.sessionType !== 'ai-mock') {
      return res.status(400).json({ message: 'Conversational answers are only available for AI mock interviews.' });
    }
    if (session.status !== 'pending') {
      return res.status(409).json({ message: 'This interview is no longer active.' });
    }

    const questionIndex = session.questions.findIndex((item) => String(item.id) === String(questionId));
    const question = session.questions[questionIndex];
    if (!question) return res.status(404).json({ message: 'Question not found in this interview.' });

    const existingAnswer = session.userAnswers.find((item) => String(item.questionId) === String(questionId));
    if (existingAnswer) {
      existingAnswer.answerText = answerText;
    } else {
      session.userAnswers.push({
        questionId: question.id,
        answerText,
        selectedIndex: null,
        selectedAnswer: '',
      });
    }
    await session.save();

    const existingFollowUp = session.questions.find((item) =>
      item.isFollowUp && String(item.parentQuestionId) === String(questionId));
    if (question.interviewerResponse && (!question.isFollowUp || existingAnswer)) {
      return res.json({
        interviewerResponse: question.interviewerResponse,
        followUp: existingFollowUp ? sanitizeQuestionsForClient([existingFollowUp])[0] : null,
      });
    }

    const followUpCount = session.questions.filter((item) => item.isFollowUp).length;
    const allowFollowUp = !question.isFollowUp && !existingFollowUp && followUpCount < 5 && answerText.trim().length > 0;
    const turn = await generateInterviewerTurn({
      session,
      question,
      answerText,
      allowFollowUp,
    });

    question.interviewerResponse = turn.interviewerResponse;
    let followUp = null;
    if (turn.followUpQuestion) {
      const followUpId = `followup-${followUpCount + 1}`;
      const followUpQuestion = {
        id: followUpId,
        questionId: followUpId,
        question: turn.followUpQuestion,
        type: 'open-ended',
        questionType: 'open-ended',
        choices: [],
        options: [],
        expectedKeyPoints: turn.followUpExpectedKeyPoints,
        idealAnswer: turn.followUpIdealAnswer,
        category: question.category || 'Resume-Based Technical',
        topic: question.topic || question.relatedSkill || '',
        difficulty: question.difficulty || session.difficulty,
        relatedSkill: question.relatedSkill || '',
        isFollowUp: true,
        parentQuestionId: question.id,
      };
      session.questions.splice(questionIndex + 1, 0, followUpQuestion);
      followUp = sanitizeQuestionsForClient([followUpQuestion])[0];
    }

    await session.save();
    return res.json({ interviewerResponse: turn.interviewerResponse, followUp });
  } catch (error) {
    console.error('Failed to process AI mock interview turn', error);
    return res.status(503).json({
      message: 'The AI interviewer could not process that answer. Your answer is saved; please retry.',
    });
  }
};

// AI Mock submit — stores open-ended text answers and evaluates via Gemini if available
export const submitAIMockInterview = async (req, res) => {
  try {
    const userId = req.user?.id;
    const { userAnswers } = req.body || {};

    if (!Array.isArray(userAnswers)) return res.status(400).json({ message: 'userAnswers must be an array' });

    // Session already loaded and ownership-verified by sessionOwnership middleware
    const session = req.interviewSession;

    // Prevent re-submission
    if (session.status === 'graded' || session.status === 'submitted') {
      return res.status(409).json({ message: 'This session has already been submitted and graded' });
    }

    // Store text answers
    session.userAnswers = userAnswers.map((a) => ({
      questionId:    a.questionId ?? a.id ?? null,
      answerText:    a.answerText || '',
      selectedIndex: null,
      selectedAnswer: '',
    }));

    // Evaluate answers using the structured evaluation service
    const questions = session.questions || [];

    if (isGeminiConfigured) {
      try {
        const result = await evaluateAllOpenEndedAnswers({
          questions,
          userAnswers:     session.userAnswers,
          jobTitle:        session.jobTitle,
          experienceLevel: session.experienceLevel,
        });
        session.evaluationResult = result;
      } catch (aiErr) {
        console.warn(`[interviewController] AI mock evaluation failed: ${aiErr.message}`);
      }
    }

    // Local fallback — always disclosed as 'fallback', never as AI evaluation
    if (!session.evaluationResult) {
      const { evaluateAllOpenEndedAnswers: evalLocal } = await import('../services/interviewEvaluationService.js');
      const fallbackResult = await evalLocal({
        questions,
        userAnswers:     session.userAnswers,
        jobTitle:        session.jobTitle,
        experienceLevel: session.experienceLevel,
      });
      session.evaluationResult = fallbackResult;
    }

    try {
      session.evaluationResult.performanceAnalysis = await analyzeInterviewPerformance({
        questions,
        userAnswers: session.userAnswers,
        evaluations: session.evaluationResult.evaluations || [],
        jobTitle: session.jobTitle,
        experienceLevel: session.experienceLevel,
        sessionType: session.sessionType,
      });
    } catch (analysisError) {
      console.error('[interviewController] AI mock performance analysis failed:', analysisError.message);
      session.evaluationResult.performanceAnalysis = unavailablePerformanceAnalysis({
        sessionType: session.sessionType,
        questions,
        userAnswers: session.userAnswers,
        evaluations: session.evaluationResult.evaluations || [],
        reason: 'Your interview was graded, but Gemini could not generate the detailed performance analysis.',
      });
    }

    session.status = 'graded';
    await session.save();

    return res.json({ message: 'AI mock interview submitted', sessionId: session._id, evaluationResult: session.evaluationResult });
  } catch (error) {
    console.error('Failed to submit AI mock interview', error);
    return res.status(500).json({ message: 'Failed to submit AI mock interview' });
  }
};

export const getAnalytics = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const analytics = await getDashboardAnalytics(userId);
    return res.json({ success: true, analytics });
  } catch (err) {
    next(err);
  }
};
