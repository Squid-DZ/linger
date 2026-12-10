import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createDatabase } from '../src/core/db/database.js';
import { runMigrations } from '../src/core/db/migrations.js';

const databaseUrl = process.env.DATABASE_URL;
const migrationsDirectory = fileURLToPath(new URL('../drizzle', import.meta.url));

describe.skipIf(!databaseUrl)('PostgreSQL 19 与迁移', () => {
  it('连接数据库并幂等应用 pgvector 迁移', async () => {
    const database = createDatabase(databaseUrl!);

    try {
      expect(await database.check()).toBe(true);

      const first = await runMigrations(database.pool, migrationsDirectory);
      expect(first.applied).toContain('0000_enable_pgvector.sql');

      const second = await runMigrations(database.pool, migrationsDirectory);
      expect(second.applied).toHaveLength(0);
      expect(second.skipped).toContain('0000_enable_pgvector.sql');

      const extension = await database.pool.query<{ extversion: string }>(
        "SELECT extversion FROM pg_extension WHERE extname = 'vector'",
      );
      expect(extension.rowCount).toBe(1);
    } finally {
      await database.close();
    }
  });
});
