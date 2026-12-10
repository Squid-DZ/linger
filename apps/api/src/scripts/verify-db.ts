import { loadConfig } from '../core/config/env.js';
import { createDatabase } from '../core/db/database.js';

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);

try {
  const extension = await database.pool.query<{ extversion: string }>(
    "SELECT extversion FROM pg_extension WHERE extname = 'vector'",
  );

  if ((extension.rowCount ?? 0) !== 1) {
    throw new Error('pgvector 扩展尚未安装');
  }

  console.log(`PostgreSQL 与 pgvector ${extension.rows[0]?.extversion ?? ''} 连接正常`);
} catch (error) {
  console.error('数据库验证失败', error);
  process.exitCode = 1;
} finally {
  await database.close();
}
