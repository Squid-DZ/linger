import { describe, expect, it } from 'vitest';

import {
  createSessionRequestSchema,
  createSessionResponseSchema,
  emailVerificationChallengeRequestSchema,
  normalizedEmailSchema,
} from '../src/index.js';

describe('认证契约', () => {
  it('规范化邮箱', () => {
    expect(normalizedEmailSchema.parse('  User@Example.COM ')).toBe('user@example.com');
  });

  it('校验挑战请求', () => {
    expect(emailVerificationChallengeRequestSchema.parse({ email: 'USER@example.com' })).toEqual({
      email: 'user@example.com',
    });
  });

  it('校验会话请求与响应', () => {
    const request = createSessionRequestSchema.parse({
      email: 'user@example.com',
      code: '012345',
      privacyConsentVersion: '2026-12-11',
    });
    expect(request.code).toBe('012345');

    expect(
      createSessionResponseSchema.parse({
        sessionToken: 'a'.repeat(43),
        expiresAt: '2027-01-10T10:00:00.000Z',
        user: {
          id: '5b1e0f6a-5cf2-4f54-9f95-a4018c0ca101',
          email: 'user@example.com',
          status: 'active',
          privacyConsentVersion: '2026-12-11',
          createdAt: '2026-12-11T10:00:00.000Z',
        },
      }),
    ).toBeTruthy();
  });

  it('拒绝非六位验证码', () => {
    expect(() =>
      createSessionRequestSchema.parse({
        email: 'user@example.com',
        code: '12345',
        privacyConsentVersion: '2026-12-11',
      }),
    ).toThrow();
  });
});
