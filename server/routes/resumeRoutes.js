import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import { resumeUpload } from '../middleware/uploadValidation.js';
import { uploadResume, getLatestResume } from '../controllers/resumeController.js';

const router = express.Router();

// All validation (size, MIME, magic bytes) is handled by resumeUpload middleware chain
router.post('/upload', authMiddleware, ...resumeUpload, uploadResume);
router.get('/',        authMiddleware, getLatestResume);

export default router;
