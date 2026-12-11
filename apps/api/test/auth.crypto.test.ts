import { describe, expect, it } from 'vitest';

import {
  digestOtp,
  digestSessionToken,
  generateOtp,
  generateSessionToken,
  safeEqualHex,
} from '../src/features/auth/auth.crypto.js';

describe('认证加密工具', () => {
  it('生成六位数字 OTP 并产生稳定 HMAC', () => {
    const otp = generateOtp();
    expect(otp).toMatch(/^\d{6}$/);
    expect(digestOtp('x'.repeat(32), 'challenge-1', otp)).toBe(
      digestOtp('x'.repeat(32), 'challenge-1', otp),
    );
  });

  it('定时安全比较拒绝不同摘要', () => {
    const left = digestOtp('x'.repeat(32), 'challenge-1', '123456');
    const right = digestOtp('x'.repeat(32), 'challenge-1', '654321');
    expect(safeEqualHex(left, left)).toBe(true);
    expect(safeEqualHex(left, right)).toBe(false);
  });

  it('会话 token 每次随机且仅保存摘要', () => {
    const first = generateSessionToken();
    const second = generateSessionToken();
    expect(first).not.toBe(second);
    expect(digestSessionToken(first)).toMatch(/^[a-f0-9]{64}$/);
    expect(digestSessionToken(first)).not.toBe(first);
  });
});
