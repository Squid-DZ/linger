import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { Pool } from 'pg';
import { describe, expect, it } from 'vitest';

import { runMigrations } from '../src/core/db/migrations.js';

const databaseUrl = process.env.DATABASE_URL;
const migrationsDirectory = fileURLToPath(new URL('../drizzle', import.meta.url));

describe.skipIf(!databaseUrl)('PostgreSQL 19 与迁移', () => {
  it('在隔离 schema 中应用并重复检查 pgvector 迁移', async () => {
    const schemaName = `linger_test_${randomUUID().replaceAll('-', '')}`;
    const adminPool = new Pool({ connectionString: databaseUrl, max: 1 });
    const schemaPool = new Pool({
      connectionString: databaseUrl,
      max: 1,
      options: `-c search_path=${schemaName},public`,
    });

    try {
      await adminPool.query('CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public');
      await adminPool.query(`CREATE SCHEMA "${schemaName}"`);

      const currentSchema = await schemaPool.query<{ schema: string }>(
        'SELECT current_schema() AS schema',
      );
      expect(currentSchema.rows[0]?.schema).toBe(schemaName);

      // 在独立 schema 中重建 002 的已有账号和未用邀请，验证真实升级路径。
      await schemaPool.query(
        await readFile(new URL('../drizzle/0001_invite_auth.sql', import.meta.url), 'utf8'),
      );
      await schemaPool.query(`CREATE TABLE _linger_migrations(name text primary key, applied_at timestamptz default now());
      INSERT INTO _linger_migrations(name) VALUES ('0001_invite_auth.sql');
      INSERT INTO users(id,email,status,privacy_consent_version,created_at,updated_at)
      VALUES(gen_random_uuid(),'legacy@example.com','active','v1',now(),now());
      INSERT INTO invitations(id,email,source,status,expires_at,created_at,updated_at)
      VALUES(gen_random_uuid(),'old@example.com','cli','issued',now()+interval '1 day',now(),now())`);
      const first = await runMigrations(schemaPool, migrationsDirectory);
      expect(first.applied).toContain('0000_enable_pgvector.sql');
      expect(first.skipped).toContain('0001_invite_auth.sql');
      expect((await schemaPool.query('SELECT nickname,password_hash FROM users')).rows).toEqual([
        { nickname: 'legacy@example.com', password_hash: null },
      ]);
      expect((await schemaPool.query('SELECT status FROM invitations')).rows).toEqual([
        { status: 'revoked' },
      ]);
      expect(first.applied).toContain('0002_registration.sql');

      const migrationLedger = await schemaPool.query<{ exists: boolean }>(
        "SELECT to_regclass(format('%I._linger_migrations', $1::text)) IS NOT NULL AS exists",
        [schemaName],
      );
      expect(migrationLedger.rows[0]?.exists).toBe(true);

      const second = await runMigrations(schemaPool, migrationsDirectory);
      expect(second.applied).toHaveLength(0);
      expect(second.skipped).toContain('0000_enable_pgvector.sql');
      expect(second.skipped).toContain('0001_invite_auth.sql');

      const extension = await adminPool.query<{ extversion: string }>(
        "SELECT extversion FROM pg_extension WHERE extname = 'vector'",
      );
      expect(extension.rowCount).toBe(1);
    } finally {
      try {
        await schemaPool.end();
      } finally {
        try {
          await adminPool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        } finally {
          await adminPool.end();
        }
      }
    }
  });
});
