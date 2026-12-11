import express from 'express';
import {
  googleAuth, register, login, getProfile,
  updateProfile, forgotPassword, resetPassword,
} from '../controllers/authController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import {
  RegisterSchema, LoginSchema, GoogleAuthSchema,
  ForgotPasswordSchema, ResetPasswordSchema, UpdateProfileSchema,
} from '../validators/authSchemas.js';

const router = express.Router();

router.post('/register',       validateBody(RegisterSchema),       register);
router.post('/login',          validateBody(LoginSchema),          login);
router.post('/google',         validateBody(GoogleAuthSchema),     googleAuth);
router.post('/forgot-password',validateBody(ForgotPasswordSchema), forgotPassword);
router.post('/reset-password', validateBody(ResetPasswordSchema),  resetPassword);
router.get('/profile',         authMiddleware,                     getProfile);
router.put('/profile',         authMiddleware, validateBody(UpdateProfileSchema), updateProfile);

export default router;
