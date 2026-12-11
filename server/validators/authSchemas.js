import { z } from 'zod';

export const RegisterSchema = z.object({
  name:     z.string().trim().min(1).max(100).optional(),
  email:    z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters')
              .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
              .regex(/[0-9]/, 'Password must contain at least one number'),
}).strict();

export const LoginSchema = z.object({
  email:    z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
}).strict();

export const GoogleAuthSchema = z.object({
  idToken: z.string().min(1, 'Google ID token is required'),
}).strict();

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
}).strict();

export const ResetPasswordSchema = z.object({
  token:    z.string().min(1, 'Reset token is required'),
  password: z.string().min(8, 'Password must be at least 8 characters')
              .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
              .regex(/[0-9]/, 'Password must contain at least one number'),
}).strict();

export const UpdateProfileSchema = z.object({
  name:     z.string().trim().min(1).max(100).optional(),
  headline: z.string().trim().max(200).optional(),
  location: z.string().trim().max(200).optional(),
  bio:      z.string().trim().max(1000).optional(),
  phone:    z.string().trim().max(20).optional(),
}).strict();
