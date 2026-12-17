import { describe, expect, it } from 'vitest';

import {
  createSessionRequestSchema,
  createSessionResponseSchema,
  emailVerificationChallengeRequestSchema,
  normalizedEmailSchema,
  registerUserSchema,
  updateNicknameSchema,
} from '../src/index.js';

describe('认证契约', () => {
  it('规范化邮箱', () => {
    expect(normalizedEmailSchema.parse('  User@Example.COM ')).toBe('user@example.com');
  });

  it('校验挑战请求', () => {
    expect(emailVerificationChallengeRequestSchema.parse({ email: 'USER@example.com' })).toEqual({
      email: 'user@example.com',
      purpose: 'login',
    });
  });

  it('校验会话请求与响应', () => {
    const request = createSessionRequestSchema.parse({
      email: 'user@example.com',
      code: '012345',
      privacyConsentVersion: '2026-12-11',
    });
    expect('code' in request && request.code).toBe('012345');

    expect(
      createSessionResponseSchema.parse({
        sessionToken: 'a'.repeat(43),
        expiresAt: '2027-01-10T10:00:00.000Z',
        user: {
          id: '5b1e0f6a-5cf2-4f54-9f95-a4018c0ca101',
          email: 'user@example.com',
          nickname: 'user',
          status: 'active',
          privacyConsentVersion: '2026-12-11',
          createdAt: '2026-12-11T10:00:00.000Z',
        },
      }),
    ).toBeTruthy();
  });

  it('拒绝无效密码长度、混用凭据和资料越权字段', () => {
    const input = {
      password: '12345678',
      privacyConsentVersion: 'v1',
      registrationToken: 'a'.repeat(43),
    };
    expect(registerUserSchema.safeParse(input).success).toBe(true);
    for (const password of ['1234567', ' '.repeat(8), 'a'.repeat(129)]) {
      expect(registerUserSchema.safeParse({ ...input, password }).success).toBe(false);
    }
    expect(
      createSessionRequestSchema.safeParse({
        method: 'password',
        email: 'me@example.com',
        password: input.password,
        privacyConsentVersion: 'v1',
        code: '123456',
      }).success,
    ).toBe(false);
    expect(
      updateNicknameSchema.safeParse({ nickname: '铃', email: 'me@example.com' }).success,
    ).toBe(false);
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
