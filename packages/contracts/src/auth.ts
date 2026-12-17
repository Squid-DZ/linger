import { z } from 'zod';

export const normalizedEmailSchema = z.string().trim().toLowerCase().email().max(254);

export const emailVerificationChallengeRequestSchema = z
  .object({
    email: normalizedEmailSchema,
    purpose: z.enum(['register', 'login']).default('login'),
  })
  .strict();

export const emailVerificationChallengeAcceptedSchema = z
  .object({
    status: z.literal('accepted'),
  })
  .strict();

const codeSchema = z.string().regex(/^\d{6}$/);
const consentSchema = z.string().min(1).max(64);
// 密码按原文处理，不自动裁剪空格。
const passwordSchema = z.string().min(8).max(128).regex(/\S/);
const registrationTokenSchema = z.string().regex(/^[\w-]{43}$/);

export const registrationVerificationSchema = z.strictObject({
  email: normalizedEmailSchema,
  code: codeSchema,
  invitationCode: z
    .string()
    .trim()
    .regex(/^[\w-]{16}$/),
});
export const registrationGrantSchema = z.strictObject({
  registrationToken: registrationTokenSchema,
  expiresIn: z.number().int().positive(),
});
export const registerUserSchema = z.strictObject({
  registrationToken: registrationTokenSchema,
  password: passwordSchema,
  privacyConsentVersion: consentSchema,
});
export const updateNicknameSchema = z.strictObject({
  nickname: z
    .string()
    .trim()
    .min(1)
    .max(254)
    .regex(/^[^\p{Cc}]+$/u),
});

// 兼容旧版未传 method 的验证码请求，严格拒绝混用两种凭据。
export const createSessionRequestSchema = z.union([
  z.strictObject({
    method: z.literal('email_code').optional(),
    email: normalizedEmailSchema,
    code: codeSchema,
    privacyConsentVersion: consentSchema,
  }),
  z.strictObject({
    method: z.literal('password'),
    email: normalizedEmailSchema,
    password: passwordSchema,
    privacyConsentVersion: consentSchema,
  }),
]);
export type RegistrationVerification = z.infer<typeof registrationVerificationSchema>;
export type RegisterUser = z.infer<typeof registerUserSchema>;

export const publicUserSchema = z
  .object({
    id: z.string().uuid(),
    nickname: z.string().min(1).max(254),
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
