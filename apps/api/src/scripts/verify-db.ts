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

  const authTables = await database.pool.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name IN ('users', 'invitations', 'email_verification_challenges', 'sessions','registration_verifications')
     ORDER BY table_name`,
  );
  if (authTables.rowCount !== 5) {
    throw new Error('认证数据库表尚未完整迁移');
  }

  console.log(
    `PostgreSQL 与 pgvector ${extension.rows[0]?.extversion ?? ''} 连接正常；认证表已就绪`,
  );
} catch (error) {
  console.error('数据库验证失败', error);
  process.exitCode = 1;
} finally {
  await database.close();
}
