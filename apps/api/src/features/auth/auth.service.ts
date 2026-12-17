import type {
  RegisterUser,
  RegistrationVerification,
  CreateSessionRequest,
  CreateSessionResponse,
} from '@linger/contracts';

import type { AuthConfig } from '../../core/config/env.js';
import {
  digestOtp,
  digestSessionToken,
  generateOtp,
  generateSessionToken,
  safeEqualHex,
} from './auth.crypto.js';
import { AuthError } from './auth.errors.js';
import type {
  AuthRepository,
  AuthUserRecord,
  ChallengeInput,
  SessionInput,
} from './auth.repository.js';
import type { AuthContext, AuthUser } from './auth.types.js';
import type { Mailer } from './mailer.js';
import { hashPassword, verifyPassword } from './password.js';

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

  async requestChallenge(
    email: string,
    purpose: 'login' | 'register' = 'login',
  ): Promise<ChallengeDeliveryResult> {
    const now = this.now();
    const code = generateOtp();
    const expiresAt = new Date(now.getTime() + this.config.AUTH_OTP_TTL_SECONDS * 1_000);
    const challenge = await this.repository.issueChallenge({
      purpose,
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
        purpose,
        code,
        expiresAt: challenge.expiresAt,
      });
      return { deliveryAttempted: true, delivered: true };
    } catch {
      return { deliveryAttempted: true, delivered: false };
    }
  }

  // 验证码只在仓储持有挑战锁时比对，不将明文交给数据库。
  private buildChallenge(email: string, code: string): ChallengeInput {
    return {
      email,
      now: this.now(),
      maxAttempts: this.config.AUTH_OTP_MAX_ATTEMPTS,
      verifyOtp: (id, digest) =>
        safeEqualHex(digest, digestOtp(this.config.AUTH_OTP_PEPPER, id, code)),
    };
  }

  async verifyRegistration(input: RegistrationVerification) {
    const registrationToken = generateSessionToken();
    const lifetimeSeconds = 600;
    const challenge = this.buildChallenge(input.email, input.code);
    const verified = await this.repository.verifyRegistration(
      challenge,
      digestSessionToken(input.invitationCode),
      digestSessionToken(registrationToken),
      new Date(challenge.now.getTime() + lifetimeSeconds * 1000),
    );
    if (!verified) throw AuthError.invalidCredentials();
    return { registrationToken, expiresIn: lifetimeSeconds };
  }

  async register(input: RegisterUser) {
    this.requireConsent(input.privacyConsentVersion);
    const passwordHash = await hashPassword(input.password);
    return this.issueSession((session) =>
      this.repository.register(
        session,
        digestSessionToken(input.registrationToken),
        passwordHash,
        input.privacyConsentVersion,
      ),
    );
  }

  async createSession(input: CreateSessionRequest) {
    this.requireConsent(input.privacyConsentVersion);
    if (input.method === 'password') {
      const hash = await this.repository.findPasswordHash(input.email);
      if (!(await verifyPassword(input.password, hash)) || !hash)
        throw AuthError.invalidCredentials();
      return this.issueSession((session) =>
        this.repository.login(session, { email: input.email, passwordHash: hash }),
      );
    }
    const challenge = this.buildChallenge(input.email, input.code);
    return this.issueSession((session) => this.repository.login(session, challenge));
  }

  private requireConsent(version: string) {
    if (version !== this.config.CURRENT_PRIVACY_VERSION) throw AuthError.privacyConsentRequired();
  }

  // 注册和登录共享同一会话策略，事务成功后才返回明文。
  private async issueSession(
    save: (session: SessionInput) => Promise<AuthUserRecord | null>,
  ): Promise<CreateSessionResponse> {
    const now = this.now();
    const sessionToken = generateSessionToken();
    const sessionExpiresAt = new Date(now.getTime() + this.config.AUTH_SESSION_TTL_DAYS * 86400000);
    const user = await save({
      now,
      sessionTokenDigest: digestSessionToken(sessionToken),
      sessionExpiresAt,
    });
    if (!user) throw AuthError.invalidCredentials();
    return {
      sessionToken,
      expiresAt: sessionExpiresAt.toISOString(),
      user: this.toPublicUser(user),
    };
  }

  async updateNickname(context: AuthContext, nickname: string) {
    return this.toPublicUser(await this.repository.updateNickname(context.user.id, nickname));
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
      nickname: user.nickname,
      status: user.status,
      privacyConsentVersion: user.privacy_consent_version,
      createdAt: user.created_at.toISOString(),
    };
  }
}
