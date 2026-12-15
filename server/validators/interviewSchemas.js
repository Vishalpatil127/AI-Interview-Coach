import { z } from 'zod';

const EXPERIENCE_LEVELS = ['Fresher', 'Junior', 'Mid-level', 'Senior', 'Lead'];
const DIFFICULTIES      = ['easy', 'medium', 'hard'];

export const GenerateInterviewSchema = z.object({
  jobTitle:        z.string().trim().min(2, 'Job title is required').max(150),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).optional().default('Mid-level'),
  difficulty:      z.enum(DIFFICULTIES).optional().default('medium'),
}).strict();

export const GenerateAIMockSchema = GenerateInterviewSchema; // same shape

export const SubmitInterviewSchema = z.object({
  userAnswers: z.array(
    z.object({
      questionId:    z.union([z.string(), z.number()]),
      selectedIndex: z.number().int().min(0).max(3).nullable().optional(),
      selectedAnswer: z.string().optional(),
      answerText:    z.string().max(5000).optional(),
    })
  ).min(1, 'userAnswers must not be empty'),
}).strict();

export const AnswerAIMockTurnSchema = z.object({
  questionId: z.union([z.string().min(1), z.number()]),
  answerText: z.string().max(5000),
}).strict();
