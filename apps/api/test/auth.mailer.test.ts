import { describe, expect, it } from 'vitest';

import { MemoryMailer } from '../src/features/auth/mailer.js';

describe('Mailer 适配器', () => {
  it('内存适配器捕获验证码邮件供测试使用', async () => {
    const mailer = new MemoryMailer();
    const expiresAt = new Date('2026-12-11T10:10:00.000Z');

    await mailer.sendVerificationCode({
      to: 'user@example.com',
      code: '123456',
      expiresAt,
    });

    expect(mailer.messages).toEqual([
      {
        to: 'user@example.com',
        code: '123456',
        expiresAt,
      },
    ]);
  });
});
