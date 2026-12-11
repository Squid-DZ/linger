import { loadAuthConfig, loadConfig } from './core/config/env.js';
import { createDatabase } from './core/db/database.js';
import { createApp } from './core/http/app.js';
import { AuthRepository } from './features/auth/auth.repository.js';
import { AuthService } from './features/auth/auth.service.js';
import { SmtpMailer } from './features/auth/mailer.js';

const config = loadConfig();
const authConfig = loadAuthConfig();
const database = createDatabase(config.DATABASE_URL);
const authService = new AuthService({
  repository: new AuthRepository(database.pool),
  mailer: new SmtpMailer(authConfig),
  config: authConfig,
});
const app = await createApp({
  config,
  database,
  auth: {
    service: authService,
    ipRateMax: authConfig.AUTH_IP_RATE_MAX,
    ipRateWindowMs: authConfig.AUTH_IP_RATE_WINDOW_SECONDS * 1_000,
  },
});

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
