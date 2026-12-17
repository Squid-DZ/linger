import { randomBytes, randomUUID } from 'node:crypto';

import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { digestSessionToken } from './auth.crypto.js';
import { AuthError } from './auth.errors.js';

export interface AuthUserRecord extends QueryResultRow {
  id: string;
  email: string;
  nickname: string;
  status: 'active' | 'disabled';
  privacy_consent_version: string;
  created_at: Date;
  updated_at: Date;
}

interface InvitationRow extends QueryResultRow {
  id: string;
  email: string | null;
  source: string;
  status: 'issued' | 'accepted' | 'revoked' | 'expired';
  expires_at: Date;
  accepted_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface ChallengeRow extends QueryResultRow {
  id: string;
  email: string;
  otp_digest: string;
  attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
  created_at: Date;
}

interface SessionUserRow extends AuthUserRecord {
  session_id: string;
  session_expires_at: Date;
  session_last_seen_at: Date | null;
}

export interface ChallengePolicy {
  lastCreatedAt: Date | null;
  hourlyCount: number;
}

export interface IssuedChallenge {
  id: string;
  expiresAt: Date;
}

export interface SessionInput {
  sessionTokenDigest: string;
  sessionExpiresAt: Date;
  now: Date;
}
export interface ChallengeInput {
  email: string;
  maxAttempts: number;
  now: Date;
  verifyOtp(challengeId: string, digest: string): boolean;
}

export interface InvitationView {
  id: string;
  email: string | null;
  source: string;
  status: InvitationRow['status'];
  effectiveStatus: InvitationRow['status'];
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export class AuthRepository {
  constructor(private readonly pool: Pool) {}

  async issueChallenge(input: {
    purpose: 'login' | 'register';
    email: string;
    expiresAt: Date;
    now: Date;
    cooldownSeconds: number;
    hourlyLimit: number;
    digestOtp(challengeId: string): string;
  }): Promise<IssuedChallenge | null> {
    return this.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `linger:challenge:${input.email}`,
      ]);

      const policy = await this.getChallengePolicy(input.email, client);
      const cooldownStart = new Date(input.now.getTime() - input.cooldownSeconds * 1_000);
      if (policy.lastCreatedAt && policy.lastCreatedAt > cooldownStart) {
        throw AuthError.rateLimited();
      }
      if (policy.hourlyCount >= input.hourlyLimit) {
        throw AuthError.rateLimited();
      }

      // 即使不投递也记录冷却，避免重复请求通过限流状态探测账号。
      const user = await client.query<{ status: AuthUserRecord['status'] }>(
        'SELECT status FROM users WHERE email=$1',
        [input.email],
      );
      const canSend =
        input.purpose === 'register' ? !user.rowCount : user.rows[0]?.status === 'active';
      const id = randomUUID();
      const otpDigest = input.digestOtp(id);
      await client.query(
        `INSERT INTO email_verification_challenges
          (id, email, purpose, otp_digest, attempts, expires_at, created_at, consumed_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6, $7)`,
        [
          id,
          input.email,
          input.purpose,
          otpDigest,
          input.expiresAt,
          input.now,
          canSend ? null : input.now,
        ],
      );

      return canSend ? { id, expiresAt: input.expiresAt } : null;
    });
  }

  // 错误次数必须随事务提交，业务失败由调用方在提交后转换为认证错误。
  private async consumeChallenge(
    client: PoolClient,
    input: ChallengeInput,
    purpose: 'login' | 'register',
  ): Promise<boolean> {
    const challengeResult = await client.query<ChallengeRow>(
      `SELECT id, email, otp_digest, attempts, expires_at, consumed_at, created_at
         FROM email_verification_challenges
         WHERE email = $1 AND purpose=$2
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
      [input.email, purpose],
    );
    const challenge = challengeResult.rows[0];

    if (
      !challenge ||
      challenge.consumed_at ||
      challenge.expires_at <= input.now ||
      challenge.attempts >= input.maxAttempts
    ) {
      return false;
    }

    if (!input.verifyOtp(challenge.id, challenge.otp_digest)) {
      await client.query(
        `UPDATE email_verification_challenges
           SET attempts = attempts + 1,
               consumed_at = CASE WHEN attempts + 1 >= $3 THEN $2 ELSE consumed_at END
           WHERE id = $1`,
        [challenge.id, input.now, input.maxAttempts],
      );
      return false;
    }

    await client.query('UPDATE email_verification_challenges SET consumed_at=$2 WHERE id=$1', [
      challenge.id,
      input.now,
    ]);
    return true;
  }

  // 验证阶段只签发资格，不占用邀请码。
  async verifyRegistration(
    input: ChallengeInput,
    invitationDigest: string,
    tokenDigest: string,
    expiresAt: Date,
  ) {
    return this.transaction(async (client) => {
      if (!(await this.consumeChallenge(client, input, 'register'))) return false;
      const result = await client.query(
        `INSERT INTO registration_verifications(token_digest,email,invitation_id,expires_at)
         SELECT $1, $2, id, $3 FROM invitations
         WHERE code_digest = $4 AND status = 'issued' AND expires_at > $5
           AND NOT EXISTS (SELECT 1 FROM users WHERE email = $2)`,
        [tokenDigest, input.email, expiresAt, invitationDigest, input.now],
      );
      return result.rowCount === 1;
    });
  }

  // 锁定资格和邀请码后才插入账号，任一约束失败均回滚。
  async register(input: SessionInput, tokenDigest: string, passwordHash: string, consent: string) {
    return this.transaction(async (client) => {
      const grant = (
        await client.query<{ email: string; invitation_id: string }>(
          `SELECT g.email, g.invitation_id
           FROM registration_verifications g
           JOIN invitations i ON i.id = g.invitation_id
           WHERE g.token_digest = $1 AND g.consumed_at IS NULL AND g.expires_at > $2
             AND i.status = 'issued' AND i.expires_at > $2
           FOR UPDATE OF g, i`,
          [tokenDigest, input.now],
        )
      ).rows[0];
      if (!grant) throw AuthError.invalidCredentials();
      // 不同邀请码仍可能竞争同一邮箱，由唯一约束裁决。
      const user = (
        await client.query<AuthUserRecord>(
          `INSERT INTO users
            (id, email, nickname, password_hash, status, privacy_consent_version, created_at, updated_at)
           VALUES ($1, $2, $2, $3, 'active', $4, $5, $5) ON CONFLICT(email) DO NOTHING
           RETURNING id, email, nickname, status, privacy_consent_version, created_at, updated_at`,
          [randomUUID(), grant.email, passwordHash, consent, input.now],
        )
      ).rows[0];
      if (!user) throw AuthError.invalidCredentials();
      await client.query(
        "UPDATE invitations SET status='accepted',accepted_at=$2,updated_at=$2,accepted_by=$3 WHERE id=$1",
        [grant.invitation_id, input.now, user.id],
      );
      await client.query(
        'UPDATE registration_verifications SET consumed_at=$2 WHERE token_digest=$1',
        [tokenDigest, input.now],
      );
      return this.insertSession(client, input, user);
    });
  }

  async findPasswordHash(email: string): Promise<string | null> {
    const result = await this.pool.query<{ password_hash: string | null }>(
      'SELECT password_hash FROM users WHERE email=$1',
      [email],
    );
    return result.rows[0]?.password_hash ?? null;
  }

  // 密码派生不持有数据库锁，写入前重新确认凭据仍匹配。
  async login(
    input: SessionInput,
    credential: ChallengeInput | { email: string; passwordHash: string },
  ) {
    return this.transaction(async (client) => {
      if ('verifyOtp' in credential && !(await this.consumeChallenge(client, credential, 'login')))
        return null;
      const user = (
        await client.query<AuthUserRecord>(
          `SELECT id,email,nickname,status,privacy_consent_version,created_at,updated_at FROM users
      WHERE email=$1 AND ($2::text IS NULL OR password_hash=$2) FOR UPDATE`,
          [credential.email, 'passwordHash' in credential ? credential.passwordHash : null],
        )
      ).rows[0];
      if (!user) return null;
      if (user.status === 'disabled') throw AuthError.accountDisabled();
      return this.insertSession(client, input, user);
    });
  }

  private async insertSession(client: PoolClient, input: SessionInput, user: AuthUserRecord) {
    await client.query(
      'INSERT INTO sessions(id,user_id,token_digest,expires_at,created_at) VALUES ($1,$2,$3,$4,$5)',
      [randomUUID(), user.id, input.sessionTokenDigest, input.sessionExpiresAt, input.now],
    );
    return user;
  }

  async updateNickname(userId: string, nickname: string) {
    const result = await this.pool.query<AuthUserRecord>(
      `UPDATE users SET nickname=$2,updated_at=now() WHERE id=$1 AND status='active'
    RETURNING id,email,nickname,status,privacy_consent_version,created_at,updated_at`,
      [userId, nickname],
    );
    if (!result.rows[0]) throw AuthError.unauthenticated();
    return result.rows[0];
  }

  async findValidSession(
    tokenDigest: string,
  ): Promise<(AuthUserRecord & { session_id: string; session_expires_at: Date }) | null> {
    const result = await this.pool.query<SessionUserRow>(
      `SELECT s.id AS session_id, s.expires_at AS session_expires_at, s.last_seen_at AS session_last_seen_at,
              u.id, u.email, u.nickname, u.status, u.privacy_consent_version, u.created_at, u.updated_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_digest = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > now()`,
      [tokenDigest],
    );
    return result.rows[0] ?? null;
  }

  async touchSession(sessionId: string, seconds: number): Promise<void> {
    await this.pool.query(
      `UPDATE sessions
       SET last_seen_at = now()
       WHERE id = $1
         AND (last_seen_at IS NULL OR last_seen_at < now() - ($2::int * interval '1 second'))`,
      [sessionId, seconds],
    );
  }

  async revokeSession(sessionId: string, now: Date): Promise<void> {
    await this.pool.query(
      `UPDATE sessions
       SET revoked_at = COALESCE(revoked_at, $2)
       WHERE id = $1`,
      [sessionId, now],
    );
  }

  // 只有首次签发返回明文，列表和撤销均使用公开 ID。
  async createInvitation(input: { source: string; expiresAt: Date; now: Date }) {
    const invitationCode = randomBytes(12).toString('base64url');
    const result = await this.pool.query<InvitationRow>(
      `INSERT INTO invitations
    (id,code_digest,source,status,expires_at,created_at,updated_at)
    VALUES($1,$2,$3,'issued',$4,$5,$5)
    RETURNING id,email,source,status,expires_at,accepted_at,revoked_at,created_at,updated_at`,
      [randomUUID(), digestSessionToken(invitationCode), input.source, input.expiresAt, input.now],
    );
    return { invitation: this.toInvitationView(result.rows[0]!, input.now), invitationCode };
  }

  async listInvitations(status?: InvitationRow['status']): Promise<InvitationView[]> {
    const result = await this.pool.query<InvitationRow>(
      `SELECT id, email, source, status, expires_at, accepted_at, revoked_at, created_at, updated_at
       FROM invitations
       WHERE ($1::text IS NULL OR status = $1)
       ORDER BY created_at DESC`,
      [status ?? null],
    );
    const now = new Date();
    return result.rows.map((row) => this.toInvitationView(row, now));
  }

  async revokeInvitation(id: string, now: Date): Promise<InvitationView | null> {
    const result = await this.pool.query<InvitationRow>(
      `UPDATE invitations
       SET status = 'revoked', revoked_at = $2, updated_at = $2
       WHERE id = $1 AND status = 'issued'
       RETURNING id, email, source, status, expires_at, accepted_at, revoked_at, created_at, updated_at`,
      [id, now],
    );
    return result.rows[0] ? this.toInvitationView(result.rows[0], now) : null;
  }

  private async getChallengePolicy(email: string, client: PoolClient): Promise<ChallengePolicy> {
    const result = await client.query<{ last_created_at: Date | null; hourly_count: number }>(
      `SELECT max(created_at) AS last_created_at,
              count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS hourly_count
       FROM email_verification_challenges
       WHERE email = $1`,
      [email],
    );
    return {
      lastCreatedAt: result.rows[0]?.last_created_at ?? null,
      hourlyCount: result.rows[0]?.hourly_count ?? 0,
    };
  }

  private toInvitationView(row: InvitationRow, now: Date): InvitationView {
    return {
      id: row.id,
      email: row.email,
      source: row.source,
      status: row.status,
      effectiveStatus: row.status === 'issued' && row.expires_at <= now ? 'expired' : row.status,
      expiresAt: row.expires_at,
      acceptedAt: row.accepted_at,
      revokedAt: row.revoked_at,
      createdAt: row.created_at,
    };
  }

  private async transaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
