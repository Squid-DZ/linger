import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/core/http/app.js';
import type { AuthService } from '../src/features/auth/auth.service.js';

const config = {
  NODE_ENV: 'test' as const,
  HOST: '127.0.0.1',
  PORT: 3000,
  LOG_LEVEL: 'silent' as const,
  DATABASE_URL: 'postgresql://linger:linger@localhost:5432/linger',
};

function fakeService() {
  return {
    authenticate: vi.fn().mockResolvedValue({
      sessionId: 'session-1',
      user: {
        id: randomUUID(),
        email: 'user@example.com',
        nickname: 'user',
        status: 'active',
        privacyConsentVersion: '2026-12-11',
        createdAt: '2026-12-11T10:00:00.000Z',
      },
    }),
    revokeCurrentSession: vi.fn().mockResolvedValue(undefined),
    requestChallenge: vi.fn().mockResolvedValue({
      deliveryAttempted: true,
      delivered: true,
    }),
    createSession: vi.fn(),
  } as unknown as AuthService;
}

async function appWithAuth() {
  const service = fakeService();
  const app = await createApp({
    config,
    auth: {
      service,
      ipRateMax: 100,
      ipRateWindowMs: 60_000,
    },
  });
  return { app, service };
}

describe('认证 HTTP 边界', () => {
  it('公开注册与昵称契约，修改昵称必须鉴权', async () => {
    const { app } = await appWithAuth();
    await app.ready();
    const paths = app.swagger().paths!;
    expect(paths['/registration-verifications']?.post).toBeDefined();
    expect(paths['/users']?.post).toBeDefined();
    expect(paths['/users/me']?.patch).toBeDefined();
    expect(
      (await app.inject({ method: 'PATCH', url: '/api/v1/users/me', payload: { nickname: '铃' } }))
        .statusCode,
    ).toBe(401);
    await app.close();
  });

  it('IP 限流返回 RFC 9457 响应', async () => {
    const service = fakeService();
    const app = await createApp({
      config,
      auth: {
        service,
        ipRateMax: 1,
        ipRateWindowMs: 60_000,
      },
    });

    const request = {
      method: 'POST' as const,
      url: '/api/v1/email-verification-challenges',
      payload: { email: 'user@example.com' },
    };
    expect((await app.inject(request)).statusCode).toBe(202);
    const limited = await app.inject(request);
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ status: 429, code: 'rate_limited' });
    await app.close();
  });

  it('缺少 Bearer 时拒绝当前用户请求', async () => {
    const { app } = await appWithAuth();
    const response = await app.inject({ method: 'GET', url: '/api/v1/users/me' });

    expect(response.statusCode, response.body).toBe(401);
    expect(response.json()).toMatchObject({ code: 'unauthenticated' });
    await app.close();
  });

  it('有效 Bearer 返回当前会话用户', async () => {
    const { app } = await appWithAuth();
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/users/me',
      headers: { authorization: `Bearer ${'a'.repeat(43)}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ email: 'user@example.com', status: 'active' });
    await app.close();
  });

  it('退出当前会话返回 204 并调用撤销服务', async () => {
    const { app, service } = await appWithAuth();
    const response = await app.inject({
      method: 'DELETE',
      url: '/api/v1/sessions/current',
      headers: { authorization: `Bearer ${'a'.repeat(43)}` },
    });

    expect(response.statusCode).toBe(204);
    expect(service.revokeCurrentSession).toHaveBeenCalledOnce();
    await app.close();
  });
});
