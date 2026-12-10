import { loadConfig } from './core/config/env.js';
import { createDatabase } from './core/db/database.js';
import { createApp } from './core/http/app.js';

const config = loadConfig();
const database = createDatabase(config.DATABASE_URL);
const app = await createApp({ config, database });

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  app.log.info({ signal }, '正在关闭 Linger API');

  await app.close();
  await database.close();
}

process.once('SIGINT', () => {
  void shutdown('SIGINT');
});

process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});

try {
  await app.listen({
    host: config.HOST,
    port: config.PORT,
  });
} catch (error) {
  app.log.error({ error }, 'Linger API 启动失败');
  await shutdown('startup-error');
  process.exitCode = 1;
}
