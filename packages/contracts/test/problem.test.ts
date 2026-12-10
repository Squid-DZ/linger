import { describe, expect, it } from 'vitest';

import { problemDetailsSchema } from '../src/index.js';

describe('Problem Details 契约', () => {
  it('接受符合 RFC 9457 的错误响应', () => {
    const problem = {
      type: 'urn:linger:problem:not-ready',
      title: '服务尚未就绪',
      status: 503,
      detail: '数据库当前不可用',
      instance: '/api/v1/health/ready',
      code: 'not_ready',
      requestId: 'request-3',
    };

    expect(problemDetailsSchema.parse(problem)).toEqual(problem);
  });

  it('拒绝错误状态码和缺失请求标识', () => {
    expect(() =>
      problemDetailsSchema.parse({
        type: 'about:blank',
        title: '错误',
        status: 200,
        code: 'invalid',
      }),
    ).toThrow();
  });
});
