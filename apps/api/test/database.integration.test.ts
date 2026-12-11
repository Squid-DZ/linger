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

      const first = await runMigrations(schemaPool, migrationsDirectory);
      expect(first.applied).toContain('0000_enable_pgvector.sql');
      expect(first.applied).toContain('0001_invite_auth.sql');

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
