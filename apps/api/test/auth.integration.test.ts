import { describe, expect, it } from 'vitest';

import { createApp } from '../src/core/http/app.js';
import type { AuthConfig } from '../src/core/config/env.js';
import { AuthRepository } from '../src/features/auth/auth.repository.js';
import { AuthService } from '../src/features/auth/auth.service.js';
import { MemoryMailer } from '../src/features/auth/mailer.js';
import { createTestDatabase } from './support/test-database.js';

const databaseUrl = process.env.DATABASE_URL;
const authConfig: AuthConfig = {
  AUTH_OTP_PEPPER: 'integration-test-pepper-at-least-32-chars',
  AUTH_SESSION_TTL_DAYS: 30,
  AUTH_OTP_TTL_SECONDS: 600,
  AUTH_OTP_MAX_ATTEMPTS: 5,
  AUTH_OTP_RESEND_SECONDS: 60,
  AUTH_OTP_HOURLY_LIMIT: 5,
  AUTH_IP_RATE_MAX: 100,
  AUTH_IP_RATE_WINDOW_SECONDS: 60,
  AUTH_INVITE_TTL_DAYS: 7,
  AUTH_SESSION_TOUCH_SECONDS: 900,
  CURRENT_PRIVACY_VERSION: '2026-12-11',
  SMTP_HOST: 'localhost',
  SMTP_PORT: 1025,
  SMTP_SECURE: false,
  SMTP_USER: undefined,
  SMTP_PASSWORD: undefined,
  MAIL_FROM: 'Linger <no-reply@linger.local>',
};

describe.skipIf(!databaseUrl)('认证数据库与 API', () => {
  it('完成邀请、OTP、会话、重登录、多设备和退出流程', async () => {
    const database = await createTestDatabase(databaseUrl!);
    const mailer = new MemoryMailer();
    let now = new Date('2026-12-11T10:00:00.000Z');
    const repository = new AuthRepository(database.pool);
    const service = new AuthService({
      repository,
      mailer,
      config: authConfig,
      now: () => now,
    });
    const app = await createApp({
      config: {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: 3000,
        LOG_LEVEL: 'silent',
        DATABASE_URL: databaseUrl!,
      },
      database: { check: async () => true },
      auth: {
        service,
        ipRateMax: 100,
        ipRateWindowMs: 60_000,
      },
    });

    try {
      const email = 'first-user@example.com';
      const invitation = await repository.createInvitation({
        email,
        source: 'cli',
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000),
        now,
      });

      const challenge = await app.inject({
        method: 'POST',
        url: '/api/v1/email-verification-challenges',
        payload: { email: ' First-User@Example.com ' },
      });
      expect(challenge.statusCode).toBe(202);
      expect(mailer.messages).toHaveLength(1);

      const firstCode = mailer.messages[0]!.code;
      const challengeRows = await database.pool.query<{ otp_digest: string }>(
        'SELECT otp_digest FROM email_verification_challenges WHERE email = $1',
        [email],
      );
      expect(challengeRows.rows[0]?.otp_digest).not.toBe(firstCode);
      expect(challengeRows.rows[0]?.otp_digest).toMatch(/^[a-f0-9]{64}$/);

      await expect(service.requestChallenge(email)).rejects.toMatchObject({
        code: 'rate_limited',
      });

      const wrongConsent = await app.inject({
        method: 'POST',
        url: '/api/v1/sessions',
        payload: {
          email,
          code: firstCode,
          privacyConsentVersion: 'expired-version',
        },
      });
      expect(wrongConsent.statusCode).toBe(400);
      expect(wrongConsent.json().code).toBe('privacy_consent_required');

      const firstSession = await app.inject({
        method: 'POST',
        url: '/api/v1/sessions',
        payload: {
          email,
          code: firstCode,
          privacyConsentVersion: authConfig.CURRENT_PRIVACY_VERSION,
        },
      });
      expect(firstSession.statusCode).toBe(201);
      const firstBody = firstSession.json();
      const sessionRows = await database.pool.query<{ token_digest: string }>(
        'SELECT token_digest FROM sessions WHERE user_id = $1',
        [firstBody.user.id],
      );
      expect(sessionRows.rows[0]?.token_digest).not.toBe(firstBody.sessionToken);
      expect(sessionRows.rows[0]?.token_digest).toMatch(/^[a-f0-9]{64}$/);

      const me = await app.inject({
        method: 'GET',
        url: '/api/v1/users/me',
        headers: { authorization: `Bearer ${firstBody.sessionToken}` },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json().email).toBe(email);
      const touched = await database.pool.query<{ last_seen_at: Date | null }>(
        'SELECT last_seen_at FROM sessions WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1',
        [firstBody.user.id],
      );
      expect(touched.rows[0]?.last_seen_at).toBeTruthy();

      now = new Date(now.getTime() + 61_000);
      await app.inject({
        method: 'POST',
        url: '/api/v1/email-verification-challenges',
        payload: { email },
      });
      const secondCode = mailer.messages.at(-1)!.code;
      const secondSession = await app.inject({
        method: 'POST',
        url: '/api/v1/sessions',
        payload: {
          email,
          code: secondCode,
          privacyConsentVersion: authConfig.CURRENT_PRIVACY_VERSION,
        },
      });
      expect(secondSession.statusCode).toBe(201);

      const logout = await app.inject({
        method: 'DELETE',
        url: '/api/v1/sessions/current',
        headers: { authorization: `Bearer ${firstBody.sessionToken}` },
      });
      expect(logout.statusCode).toBe(204);

      const revokedMe = await app.inject({
        method: 'GET',
        url: '/api/v1/users/me',
        headers: { authorization: `Bearer ${firstBody.sessionToken}` },
      });
      expect(revokedMe.statusCode).toBe(401);

      const otherDeviceMe = await app.inject({
        method: 'GET',
        url: '/api/v1/users/me',
        headers: { authorization: `Bearer ${secondSession.json().sessionToken}` },
      });
      expect(otherDeviceMe.statusCode).toBe(200);

      await database.pool.query("UPDATE users SET status = 'disabled' WHERE email = $1", [email]);
      const disabledMe = await app.inject({
        method: 'GET',
        url: '/api/v1/users/me',
        headers: { authorization: `Bearer ${secondSession.json().sessionToken}` },
      });
      expect(disabledMe.statusCode).toBe(401);
      expect(disabledMe.json().code).toBe('account_disabled');
      expect(invitation.invitation.status).toBe('issued');
    } finally {
      await app.close();
      await database.cleanup();
    }
  });

  it('未受邀邮箱返回同形响应但不投递邮件', async () => {
    const database = await createTestDatabase(databaseUrl!);
    const mailer = new MemoryMailer();
    const repository = new AuthRepository(database.pool);
    const service = new AuthService({
      repository,
      mailer,
      config: authConfig,
      now: () => new Date('2026-12-11T10:00:00.000Z'),
    });
    const app = await createApp({
      config: {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: 3000,
        LOG_LEVEL: 'silent',
        DATABASE_URL: databaseUrl!,
      },
      auth: { service, ipRateMax: 100, ipRateWindowMs: 60_000 },
    });

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/email-verification-challenges',
        payload: { email: 'unknown@example.com' },
      });
      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ status: 'accepted' });
      expect(mailer.messages).toHaveLength(0);
    } finally {
      await app.close();
      await database.cleanup();
    }
  });

  it('并发使用同一 OTP 只创建一个会话', async () => {
    const database = await createTestDatabase(databaseUrl!);
    const mailer = new MemoryMailer();
    const now = new Date('2026-12-11T10:00:00.000Z');
    const repository = new AuthRepository(database.pool);
    const service = new AuthService({ repository, mailer, config: authConfig, now: () => now });
    const email = 'concurrent@example.com';

    try {
      await repository.createInvitation({
        email,
        source: 'cli',
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000),
        now,
      });
      await service.requestChallenge(email);
      const code = mailer.messages[0]!.code;

      const results = await Promise.allSettled([
        service.createSession({
          email,
          code,
          privacyConsentVersion: authConfig.CURRENT_PRIVACY_VERSION,
        }),
        service.createSession({
          email,
          code,
          privacyConsentVersion: authConfig.CURRENT_PRIVACY_VERSION,
        }),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    } finally {
      await database.cleanup();
    }
  });

  it('错误 OTP 达到上限后消费挑战', async () => {
    const database = await createTestDatabase(databaseUrl!);
    const mailer = new MemoryMailer();
    const now = new Date('2026-12-11T10:00:00.000Z');
    const repository = new AuthRepository(database.pool);
    const service = new AuthService({ repository, mailer, config: authConfig, now: () => now });
    const email = 'attempts@example.com';

    try {
      await repository.createInvitation({
        email,
        source: 'cli',
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000),
        now,
      });
      await service.requestChallenge(email);
      const correctCode = mailer.messages[0]!.code;
      const wrongCode = correctCode === '000000' ? '000001' : '000000';

      for (let attempt = 0; attempt < 5; attempt += 1) {
        await expect(
          service.createSession({
            email,
            code: wrongCode,
            privacyConsentVersion: authConfig.CURRENT_PRIVACY_VERSION,
          }),
        ).rejects.toMatchObject({ code: 'invalid_credentials' });
      }

      await expect(
        service.createSession({
          email,
          code: correctCode,
          privacyConsentVersion: authConfig.CURRENT_PRIVACY_VERSION,
        }),
      ).rejects.toMatchObject({ code: 'invalid_credentials' });

      const challenge = await database.pool.query<{ attempts: number; consumed_at: Date | null }>(
        'SELECT attempts, consumed_at FROM email_verification_challenges WHERE email = $1',
        [email],
      );
      expect(challenge.rows[0]?.attempts).toBe(5);
      expect(challenge.rows[0]?.consumed_at).toBeTruthy();
    } finally {
      await database.cleanup();
    }
  });

  it('过期 OTP 不能创建会话', async () => {
    const database = await createTestDatabase(databaseUrl!);
    const mailer = new MemoryMailer();
    let now = new Date('2026-12-11T10:00:00.000Z');
    const repository = new AuthRepository(database.pool);
    const service = new AuthService({ repository, mailer, config: authConfig, now: () => now });
    const email = 'expired@example.com';

    try {
      await repository.createInvitation({
        email,
        source: 'cli',
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000),
        now,
      });
      await service.requestChallenge(email);
      const code = mailer.messages[0]!.code;
      now = new Date(now.getTime() + 601_000);

      await expect(
        service.createSession({
          email,
          code,
          privacyConsentVersion: authConfig.CURRENT_PRIVACY_VERSION,
        }),
      ).rejects.toMatchObject({ code: 'invalid_credentials' });
    } finally {
      await database.cleanup();
    }
  });
});
