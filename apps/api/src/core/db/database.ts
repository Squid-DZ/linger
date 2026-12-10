import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export interface DatabaseProbe {
  check(): Promise<boolean>;
}

export interface AppDatabase extends DatabaseProbe {
  pool: Pool;
  orm: NodePgDatabase<Record<string, never>>;
  close(): Promise<void>;
}

export function createDatabase(connectionString: string): AppDatabase {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 1_000,
    max: 5,
  });

  return {
    pool,
    orm: drizzle(pool),
    async check() {
      try {
        await pool.query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },
    async close() {
      await pool.end();
    },
  };
}
