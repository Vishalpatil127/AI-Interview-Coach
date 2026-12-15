import express from 'express';
import authMiddleware    from '../middleware/authMiddleware.js';
import sessionOwnership  from '../middleware/sessionOwnership.js';
import { validateBody, validateQuery }  from '../middleware/validate.js';
import { PaginationSchema } from '../validators/paginationSchema.js';
import {
  GenerateInterviewSchema,
  GenerateAIMockSchema,
  SubmitInterviewSchema,
  AnswerAIMockTurnSchema,
} from '../validators/interviewSchemas.js';
import {
  generateInterview,
  generateAIMockInterview,
  getInterviewSession,
  submitInterviewSession,
  evaluateInterviewSession,
  getInterviewHistory,
  submitAIMockInterview,
  answerAIMockTurn,
  getAnalytics,
} from '../controllers/interviewController.js';

const router = express.Router();

router.get('/analytics',          authMiddleware,                                        getAnalytics);
router.post('/generate',          authMiddleware, validateBody(GenerateInterviewSchema), generateInterview);
router.post('/generate-ai-mock',  authMiddleware, validateBody(GenerateAIMockSchema),    generateAIMockInterview);
router.get('/history',            authMiddleware, validateQuery(PaginationSchema),       getInterviewHistory);
router.get('/:id',                authMiddleware, sessionOwnership,                      getInterviewSession);
router.post('/:sessionId/turn',   authMiddleware, sessionOwnership, validateBody(AnswerAIMockTurnSchema), answerAIMockTurn);
router.put('/:sessionId/submit',  authMiddleware, sessionOwnership, validateBody(SubmitInterviewSchema), submitInterviewSession);
router.put('/:sessionId/submit-ai-mock', authMiddleware, sessionOwnership, validateBody(SubmitInterviewSchema), submitAIMockInterview);
router.post('/:sessionId/evaluate',      authMiddleware, sessionOwnership,               evaluateInterviewSession);

export default router;
