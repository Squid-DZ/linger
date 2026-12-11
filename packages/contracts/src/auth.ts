import { z } from 'zod';

export const normalizedEmailSchema = z.string().trim().toLowerCase().email().max(254);

export const emailVerificationChallengeRequestSchema = z
  .object({
    email: normalizedEmailSchema,
  })
  .strict();

export const emailVerificationChallengeAcceptedSchema = z
  .object({
    status: z.literal('accepted'),
  })
  .strict();

export const createSessionRequestSchema = z
  .object({
    email: normalizedEmailSchema,
    code: z.string().regex(/^\d{6}$/),
    privacyConsentVersion: z.string().min(1).max(64),
  })
  .strict();

export const publicUserSchema = z
  .object({
    id: z.string().uuid(),
    email: normalizedEmailSchema,
    status: z.enum(['active', 'disabled']),
    privacyConsentVersion: z.string().min(1),
    createdAt: z.string().datetime(),
  })
  .strict();

export const createSessionResponseSchema = z
  .object({
    sessionToken: z.string().min(32),
    expiresAt: z.string().datetime(),
    user: publicUserSchema,
  })
  .strict();

export type NormalizedEmail = z.infer<typeof normalizedEmailSchema>;
export type EmailVerificationChallengeRequest = z.infer<
  typeof emailVerificationChallengeRequestSchema
>;
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type CreateSessionResponse = z.infer<typeof createSessionResponseSchema>;
