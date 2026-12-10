import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/core/http/app.js';

const config = {
  NODE_ENV: 'test' as const,
  HOST: '127.0.0.1',
  PORT: 3000,
  LOG_LEVEL: 'silent' as const,
  DATABASE_URL: 'postgresql://linger:linger@localhost:5432/linger',
};

describe('健康资源', () => {
  it('存活检查不依赖数据库', async () => {
    const database = { check: vi.fn().mockRejectedValue(new Error('offline')) };
    const app = await createApp({ config, database });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/health/live',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'ok' });
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.headers['cache-control']).toBe('no-store');
    expect(database.check).not.toHaveBeenCalled();

    await app.close();
  });

  it('数据库可用时就绪检查成功', async () => {
    const app = await createApp({
      config,
      database: { check: vi.fn().mockResolvedValue(true) },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/health/ready',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ok',
      checks: { database: 'ok' },
    });

    await app.close();
  });

  it('数据库不可用时就绪检查返回 Problem Details', async () => {
    const app = await createApp({
      config,
      database: { check: vi.fn().mockResolvedValue(false) },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/health/ready',
    });

    expect(response.statusCode).toBe(503);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({
      type: 'urn:linger:problem:not-ready',
      status: 503,
      code: 'not_ready',
    });
    expect(response.json().requestId).toBe(response.headers['x-request-id']);

    await app.close();
  });

  it('未知资源返回统一 404 错误和请求标识', async () => {
    const app = await createApp({ config });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/unknown',
    });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({
      status: 404,
      code: 'not_found',
    });
    expect(response.json().requestId).toBe(response.headers['x-request-id']);

    await app.close();
  });
});
