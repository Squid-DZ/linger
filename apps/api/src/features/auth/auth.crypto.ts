import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function digestOtp(pepper: string, challengeId: string, otp: string): string {
  return createHmac('sha256', pepper).update(`${challengeId}:${otp}`).digest('hex');
}

export function safeEqualHex(left: string, right: string): boolean {
  if (!/^[a-f0-9]+$/i.test(left) || !/^[a-f0-9]+$/i.test(right)) {
    return false;
  }

  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function digestSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
