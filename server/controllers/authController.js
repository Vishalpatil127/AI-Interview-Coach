/**
 * authController.js
 *
 * Thin HTTP handler — delegates all business logic to authService.
 * Responsibilities: parse request, call service, format response.
 */

import * as authService from '../services/authService.js';
import { ok, created, serverError, badRequest } from '../utils/apiResponse.js';

export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const result = await authService.registerUser({ name, email, password });
    return created(res, result, { message: 'Account created successfully' });
  } catch (err) {
    next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await authService.loginUser({ email, password });
    // Flat response — client reads data.token and data.user directly
    return res.status(200).json({ ...result, message: 'Signed in successfully' });
  } catch (err) {
    next(err);
  }
};

export const googleAuth = async (req, res, next) => {
  try {
    const { idToken } = req.body;
    if (!idToken) return badRequest(res, 'Google ID token is required');
    const result = await authService.googleSignIn(idToken);
    return res.status(200).json({ ...result, message: 'Signed in with Google' });
  } catch (err) {
    next(err);
  }
};

export const getProfile = async (req, res, next) => {
  try {
    const user = await authService.getUserProfile(req.user.id);
    return ok(res, { user });
  } catch (err) {
    next(err);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const user = await authService.updateUserProfile(req.user.id, req.body);
    return ok(res, { user }, { message: 'Profile updated successfully' });
  } catch (err) {
    next(err);
  }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const message = await authService.requestPasswordReset(email);
    return ok(res, null, { message });
  } catch (err) {
    next(err);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;
    await authService.resetPassword(token, password);
    return ok(res, null, { message: 'Password reset successfully. You can now sign in with your new password.' });
  } catch (err) {
    next(err);
  }
};
