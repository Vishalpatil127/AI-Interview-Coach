import express from 'express';
import {
  googleAuth, register, login, getProfile,
  updateProfile, forgotPassword, resetPassword,
} from '../controllers/authController.js';
import authMiddleware          from '../middleware/authMiddleware.js';
import { validateBody }        from '../middleware/validate.js';

const router = express.Router();

router.post('/register',
  validateBody({ email: 'required|email', password: `required|min:8` }),
  register
);

router.post('/login',
  validateBody({ email: 'required|email', password: 'required' }),
  login
);

router.post('/google',   googleAuth);
router.post('/forgot-password', validateBody({ email: 'required|email' }), forgotPassword);
router.post('/reset-password',  validateBody({ token: 'required', password: `required|min:8` }), resetPassword);

router.get('/profile',   authMiddleware, getProfile);
router.put('/profile',   authMiddleware, updateProfile);

export default router;
