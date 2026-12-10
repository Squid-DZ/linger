import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { Pool } from 'pg';

const migrationTableSql = `
  CREATE TABLE IF NOT EXISTS _linger_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )
`;

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(
  pool: Pool,
  migrationsDirectory: string,
): Promise<MigrationResult> {
  await pool.query(migrationTableSql);

  const files = (await readdir(migrationsDirectory)).filter((file) => file.endsWith('.sql')).sort();

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    const existing = await pool.query<{ name: string }>(
      'SELECT name FROM _linger_migrations WHERE name = $1',
      [file],
    );

    if ((existing.rowCount ?? 0) > 0) {
      skipped.push(file);
      continue;
    }

    const sql = await readFile(path.join(migrationsDirectory, file), 'utf8');
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`linger:${file}`]);

      const lockedExisting = await client.query<{ name: string }>(
        'SELECT name FROM _linger_migrations WHERE name = $1',
        [file],
      );

      if ((lockedExisting.rowCount ?? 0) === 0) {
        await client.query(sql);
        await client.query('INSERT INTO _linger_migrations (name) VALUES ($1)', [file]);
        applied.push(file);
      } else {
        skipped.push(file);
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  return { applied, skipped };
}
