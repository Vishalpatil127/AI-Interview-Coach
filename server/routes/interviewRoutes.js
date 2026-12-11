import express from 'express';
import authMiddleware    from '../middleware/authMiddleware.js';
import sessionOwnership  from '../middleware/sessionOwnership.js';
import { validateBody }  from '../middleware/validate.js';
import {
  GenerateInterviewSchema,
  GenerateAIMockSchema,
  SubmitInterviewSchema,
} from '../validators/interviewSchemas.js';
import {
  generateInterview,
  generateAIMockInterview,
  getInterviewSession,
  submitInterviewSession,
  evaluateInterviewSession,
  getInterviewHistory,
  submitAIMockInterview,
} from '../controllers/interviewController.js';

const router = express.Router();

router.post('/generate',          authMiddleware, validateBody(GenerateInterviewSchema), generateInterview);
router.post('/generate-ai-mock',  authMiddleware, validateBody(GenerateAIMockSchema),    generateAIMockInterview);
router.get('/history',            authMiddleware,                                        getInterviewHistory);
router.get('/:id',                authMiddleware, sessionOwnership,                      getInterviewSession);
router.put('/:sessionId/submit',  authMiddleware, sessionOwnership, validateBody(SubmitInterviewSchema), submitInterviewSession);
router.put('/:sessionId/submit-ai-mock', authMiddleware, sessionOwnership, validateBody(SubmitInterviewSchema), submitAIMockInterview);
router.post('/:sessionId/evaluate',      authMiddleware, sessionOwnership,               evaluateInterviewSession);

export default router;
