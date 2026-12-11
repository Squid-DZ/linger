import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { Pool } from 'pg';

import { runMigrations } from '../../src/core/db/migrations.js';

const migrationsDirectory = fileURLToPath(new URL('../../drizzle', import.meta.url));

export async function createTestDatabase(connectionString: string) {
  const schemaName = `linger_auth_test_${randomUUID().replaceAll('-', '')}`;
  const adminPool = new Pool({ connectionString, max: 1 });
  const pool = new Pool({
    connectionString,
    max: 4,
    options: `-c search_path=${schemaName},public`,
  });

  await adminPool.query('CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public');
  await adminPool.query(`CREATE SCHEMA "${schemaName}"`);
  await runMigrations(pool, migrationsDirectory);

  return {
    pool,
    async cleanup() {
      try {
        await pool.end();
      } finally {
        try {
          await adminPool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        } finally {
          await adminPool.end();
        }
      }
    },
  };
}
