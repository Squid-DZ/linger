import { describe, expect, it } from 'vitest';

import { liveHealthResponseSchema, readyHealthResponseSchema } from '../src/index.js';

describe('健康响应契约', () => {
  it('接受存活响应', () => {
    expect(
      liveHealthResponseSchema.parse({
        status: 'ok',
        requestId: 'request-1',
      }),
    ).toEqual({
      status: 'ok',
      requestId: 'request-1',
    });
  });

  it('接受就绪响应', () => {
    expect(
      readyHealthResponseSchema.parse({
        status: 'ok',
        checks: { database: 'ok' },
        requestId: 'request-2',
      }),
    ).toEqual({
      status: 'ok',
      checks: { database: 'ok' },
      requestId: 'request-2',
    });
  });

  it('拒绝缺少请求标识的健康响应', () => {
    expect(() => liveHealthResponseSchema.parse({ status: 'ok' })).toThrow();
  });
});
