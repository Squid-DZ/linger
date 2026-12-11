import type { CreateSessionResponse } from '@linger/contracts';

import type { AuthConfig } from '../../core/config/env.js';
import {
  digestOtp,
  digestSessionToken,
  generateOtp,
  generateSessionToken,
  safeEqualHex,
} from './auth.crypto.js';
import { AuthError } from './auth.errors.js';
import type { AuthRepository, AuthUserRecord } from './auth.repository.js';
import type { AuthContext, AuthUser } from './auth.types.js';
import type { Mailer } from './mailer.js';

export interface ChallengeDeliveryResult {
  deliveryAttempted: boolean;
  delivered: boolean;
}

export interface AuthServiceOptions {
  repository: AuthRepository;
  mailer: Mailer;
  config: AuthConfig;
  now?: () => Date;
}

export class AuthService {
  private readonly repository: AuthRepository;
  private readonly mailer: Mailer;
  private readonly config: AuthConfig;
  private readonly now: () => Date;

  constructor(options: AuthServiceOptions) {
    this.repository = options.repository;
    this.mailer = options.mailer;
    this.config = options.config;
    this.now = options.now ?? (() => new Date());
  }

  async requestChallenge(email: string): Promise<ChallengeDeliveryResult> {
    const now = this.now();
    const code = generateOtp();
    const expiresAt = new Date(now.getTime() + this.config.AUTH_OTP_TTL_SECONDS * 1_000);
    const challenge = await this.repository.issueChallenge({
      email,
      expiresAt,
      now,
      cooldownSeconds: this.config.AUTH_OTP_RESEND_SECONDS,
      hourlyLimit: this.config.AUTH_OTP_HOURLY_LIMIT,
      digestOtp: (challengeId) => digestOtp(this.config.AUTH_OTP_PEPPER, challengeId, code),
    });

    if (!challenge) {
      return { deliveryAttempted: false, delivered: false };
    }

    try {
      await this.mailer.sendVerificationCode({
        to: email,
        code,
        expiresAt: challenge.expiresAt,
      });
      return { deliveryAttempted: true, delivered: true };
    } catch {
      return { deliveryAttempted: true, delivered: false };
    }
  }

  async createSession(input: {
    email: string;
    code: string;
    privacyConsentVersion: string;
  }): Promise<CreateSessionResponse> {
    if (input.privacyConsentVersion !== this.config.CURRENT_PRIVACY_VERSION) {
      throw AuthError.privacyConsentRequired();
    }

    const now = this.now();
    const sessionToken = generateSessionToken();
    const result = await this.repository.createSessionFromChallenge({
      email: input.email,
      privacyConsentVersion: input.privacyConsentVersion,
      sessionTokenDigest: digestSessionToken(sessionToken),
      sessionExpiresAt: new Date(
        now.getTime() + this.config.AUTH_SESSION_TTL_DAYS * 24 * 60 * 60 * 1_000,
      ),
      maxAttempts: this.config.AUTH_OTP_MAX_ATTEMPTS,
      now,
      verifyOtp: (challengeId, digest) =>
        safeEqualHex(digest, digestOtp(this.config.AUTH_OTP_PEPPER, challengeId, input.code)),
    });

    if (result.outcome === 'invalid') {
      throw AuthError.invalidCredentials();
    }
    if (result.outcome === 'disabled') {
      throw AuthError.accountDisabled();
    }

    return {
      sessionToken,
      expiresAt: new Date(
        now.getTime() + this.config.AUTH_SESSION_TTL_DAYS * 24 * 60 * 60 * 1_000,
      ).toISOString(),
      user: this.toPublicUser(result.user),
    };
  }

  async authenticate(sessionToken: string): Promise<AuthContext> {
    const session = await this.repository.findValidSession(digestSessionToken(sessionToken));
    if (!session) {
      throw AuthError.unauthenticated();
    }
    if (session.status === 'disabled') {
      throw AuthError.accountDisabled();
    }

    const staleBefore = new Date(
      this.now().getTime() - this.config.AUTH_SESSION_TOUCH_SECONDS * 1_000,
    );
    if (!session.session_last_seen_at || session.session_last_seen_at < staleBefore) {
      await this.repository.touchSession(
        session.session_id,
        this.config.AUTH_SESSION_TOUCH_SECONDS,
      );
    }

    return {
      sessionId: session.session_id,
      user: this.toPublicUser(session),
    };
  }

  async revokeCurrentSession(context: AuthContext): Promise<void> {
    await this.repository.revokeSession(context.sessionId, this.now());
  }

  private toPublicUser(user: AuthUserRecord): AuthUser {
    return {
      id: user.id,
      email: user.email,
      status: user.status,
      privacyConsentVersion: user.privacy_consent_version,
      createdAt: user.created_at.toISOString(),
    };
  }
}
