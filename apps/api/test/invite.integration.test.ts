import { describe, expect, it } from 'vitest';

import { AuthRepository } from '../src/features/auth/auth.repository.js';
import { createTestDatabase } from './support/test-database.js';

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('邀请仓储', () => {
  it('创建、复用、列出和撤销邀请', async () => {
    const database = await createTestDatabase(databaseUrl!);
    const repository = new AuthRepository(database.pool);
    const now = new Date('2026-12-11T10:00:00.000Z');
    const email = 'invite@example.com';

    try {
      const first = await repository.createInvitation({
        email,
        source: 'cli',
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000),
        now,
      });
      expect(first.reused).toBe(false);

      const second = await repository.createInvitation({
        email,
        source: 'cli',
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000),
        now,
      });
      expect(second.reused).toBe(true);
      expect(second.invitation.id).toBe(first.invitation.id);

      expect(await repository.listInvitations('issued')).toHaveLength(1);
      const revoked = await repository.revokeInvitation(first.invitation.id, now);
      expect(revoked?.status).toBe('revoked');
      expect(await repository.listInvitations('issued')).toHaveLength(0);
    } finally {
      await database.cleanup();
    }
  });
});
