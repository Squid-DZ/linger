import { randomUUID } from 'node:crypto';

import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { AuthError } from './auth.errors.js';

export interface AuthUserRecord extends QueryResultRow {
  id: string;
  email: string;
  status: 'active' | 'disabled';
  privacy_consent_version: string;
  created_at: Date;
  updated_at: Date;
}

interface InvitationRow extends QueryResultRow {
  id: string;
  email: string;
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
  invitation_id: string | null;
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

export interface Eligibility {
  activeUserId: string | null;
  invitationId: string | null;
}

export interface ChallengePolicy {
  lastCreatedAt: Date | null;
  hourlyCount: number;
}

export interface IssuedChallenge {
  id: string;
  expiresAt: Date;
}

export interface ChallengeSessionInput {
  email: string;
  privacyConsentVersion: string;
  sessionTokenDigest: string;
  sessionExpiresAt: Date;
  maxAttempts: number;
  now: Date;
  verifyOtp(challengeId: string, digest: string): boolean;
}

export type ChallengeSessionResult =
  | { outcome: 'ok'; sessionId: string; user: AuthUserRecord }
  | { outcome: 'invalid' }
  | { outcome: 'disabled' };

export interface InvitationView {
  id: string;
  email: string;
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

      const eligibility = await this.findEligibility(input.email, client);
      if (!eligibility.activeUserId && !eligibility.invitationId) {
        return null;
      }

      const id = randomUUID();
      const otpDigest = input.digestOtp(id);
      await client.query(
        `INSERT INTO email_verification_challenges
          (id, email, invitation_id, otp_digest, attempts, expires_at, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6)`,
        [id, input.email, eligibility.invitationId, otpDigest, input.expiresAt, input.now],
      );

      return { id, expiresAt: input.expiresAt };
    });
  }

  async createSessionFromChallenge(input: ChallengeSessionInput): Promise<ChallengeSessionResult> {
    return this.transaction(async (client) => {
      const challengeResult = await client.query<ChallengeRow>(
        `SELECT id, email, invitation_id, otp_digest, attempts, expires_at, consumed_at, created_at
         FROM email_verification_challenges
         WHERE email = $1
         ORDER BY created_at DESC
         LIMIT 1
         FOR UPDATE`,
        [input.email],
      );
      const challenge = challengeResult.rows[0];

      if (
        !challenge ||
        challenge.consumed_at ||
        challenge.expires_at <= input.now ||
        challenge.attempts >= input.maxAttempts
      ) {
        return { outcome: 'invalid' };
      }

      if (!input.verifyOtp(challenge.id, challenge.otp_digest)) {
        await client.query(
          `UPDATE email_verification_challenges
           SET attempts = attempts + 1,
               consumed_at = CASE WHEN attempts + 1 >= $3 THEN $2 ELSE consumed_at END
           WHERE id = $1`,
          [challenge.id, input.now, input.maxAttempts],
        );
        return { outcome: 'invalid' };
      }

      let user = await this.findUserForUpdate(client, input.email);
      if (user?.status === 'disabled') {
        return { outcome: 'disabled' };
      }

      if (!user) {
        if (!challenge.invitation_id) {
          return { outcome: 'invalid' };
        }

        const invitation = await this.findInvitationForUpdate(client, challenge.invitation_id);
        if (!invitation || invitation.email !== input.email || invitation.expires_at <= input.now) {
          return { outcome: 'invalid' };
        }

        const userId = randomUUID();
        const inserted = await client.query<AuthUserRecord>(
          `INSERT INTO users
            (id, email, status, privacy_consent_version, created_at, updated_at)
           VALUES ($1, $2, 'active', $3, $4, $4)
           RETURNING id, email, status, privacy_consent_version, created_at, updated_at`,
          [userId, input.email, input.privacyConsentVersion, input.now],
        );
        user = inserted.rows[0]!;

        await client.query(
          `UPDATE invitations
           SET status = 'accepted', accepted_at = $2, updated_at = $2
           WHERE id = $1`,
          [invitation.id, input.now],
        );
      }

      const consumed = await client.query(
        `UPDATE email_verification_challenges
         SET consumed_at = $2
         WHERE id = $1 AND consumed_at IS NULL`,
        [challenge.id, input.now],
      );
      if (consumed.rowCount !== 1) {
        return { outcome: 'invalid' };
      }

      const sessionId = randomUUID();
      await client.query(
        `INSERT INTO sessions
          (id, user_id, token_digest, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [sessionId, user.id, input.sessionTokenDigest, input.sessionExpiresAt, input.now],
      );

      return { outcome: 'ok', sessionId, user };
    });
  }

  async findValidSession(
    tokenDigest: string,
  ): Promise<(AuthUserRecord & { session_id: string; session_expires_at: Date }) | null> {
    const result = await this.pool.query<SessionUserRow>(
      `SELECT s.id AS session_id, s.expires_at AS session_expires_at, s.last_seen_at AS session_last_seen_at,
              u.id, u.email, u.status, u.privacy_consent_version, u.created_at, u.updated_at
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

  async createInvitation(input: {
    email: string;
    source: string;
    expiresAt: Date;
    now: Date;
  }): Promise<{ invitation: InvitationView; reused: boolean }> {
    return this.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `linger:invite:${input.email}`,
      ]);

      const existing = await client.query<InvitationRow>(
        `SELECT id, email, source, status, expires_at, accepted_at, revoked_at, created_at, updated_at
         FROM invitations
         WHERE email = $1 AND status = 'issued' AND expires_at > $2
         FOR UPDATE`,
        [input.email, input.now],
      );
      if (existing.rows[0]) {
        return { invitation: this.toInvitationView(existing.rows[0], input.now), reused: true };
      }

      await client.query(
        `UPDATE invitations
         SET status = 'expired', updated_at = $2
         WHERE email = $1 AND status = 'issued' AND expires_at <= $2`,
        [input.email, input.now],
      );

      const id = randomUUID();
      const inserted = await client.query<InvitationRow>(
        `INSERT INTO invitations
          (id, email, source, status, expires_at, created_at, updated_at)
         VALUES ($1, $2, $3, 'issued', $4, $5, $5)
         RETURNING id, email, source, status, expires_at, accepted_at, revoked_at, created_at, updated_at`,
        [id, input.email, input.source, input.expiresAt, input.now],
      );
      return { invitation: this.toInvitationView(inserted.rows[0]!, input.now), reused: false };
    });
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

  private async findEligibility(email: string, client: PoolClient): Promise<Eligibility> {
    const result = await client.query<{
      active_user_id: string | null;
      invitation_id: string | null;
    }>(
      `SELECT
         (SELECT id FROM users WHERE email = $1 AND status = 'active') AS active_user_id,
         (SELECT id FROM invitations
          WHERE email = $1 AND status = 'issued' AND expires_at > now()
          LIMIT 1) AS invitation_id`,
      [email],
    );
    return {
      activeUserId: result.rows[0]?.active_user_id ?? null,
      invitationId: result.rows[0]?.invitation_id ?? null,
    };
  }

  private async findUserForUpdate(
    client: PoolClient,
    email: string,
  ): Promise<AuthUserRecord | null> {
    const result = await client.query<AuthUserRecord>(
      `SELECT id, email, status, privacy_consent_version, created_at, updated_at
       FROM users
       WHERE email = $1
       FOR UPDATE`,
      [email],
    );
    return result.rows[0] ?? null;
  }

  private async findInvitationForUpdate(
    client: PoolClient,
    id: string,
  ): Promise<InvitationRow | null> {
    const result = await client.query<InvitationRow>(
      `SELECT id, email, source, status, expires_at, accepted_at, revoked_at, created_at, updated_at
       FROM invitations
       WHERE id = $1 AND status = 'issued'
       FOR UPDATE`,
      [id],
    );
    return result.rows[0] ?? null;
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
