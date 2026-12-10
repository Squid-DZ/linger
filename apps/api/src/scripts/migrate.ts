import { fileURLToPath } from 'node:url';

import { loadConfig } from '../core/config/env.js';
import { createDatabase } from '../core/db/database.js';
import { runMigrations } from '../core/db/migrations.js';

const migrationsDirectory = fileURLToPath(new URL('../../drizzle', import.meta.url));
const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);

try {
  const result = await runMigrations(database.pool, migrationsDirectory);
  console.log(
    JSON.stringify(
      {
        applied: result.applied,
        skipped: result.skipped,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error('数据库迁移失败', error);
  process.exitCode = 1;
} finally {
  await database.close();
}
