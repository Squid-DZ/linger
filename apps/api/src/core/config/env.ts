import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

import { z } from 'zod';

// src 和 dist 的目录层级相同，按模块位置定位仓库根目录。
const rootEnvFile = new URL('../../../../../.env', import.meta.url);
function runtimeEnvironment(): NodeJS.ProcessEnv {
  if (existsSync(rootEnvFile)) {
    loadEnvFile(rootEnvFile);
  }
  return process.env;
}

const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const configSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z.enum(logLevels).default('info'),
    DATABASE_URL: z.string().url(),
  })
  .strict();

export type AppConfig = z.infer<typeof configSchema>;

const authConfigSchema = z
  .object({
    AUTH_OTP_PEPPER: z.string().min(32),
    AUTH_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    AUTH_OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(3_600).default(600),
    AUTH_OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    AUTH_OTP_RESEND_SECONDS: z.coerce.number().int().min(0).max(3_600).default(60),
    AUTH_OTP_HOURLY_LIMIT: z.coerce.number().int().min(1).max(100).default(5),
    AUTH_IP_RATE_MAX: z.coerce.number().int().min(1).max(10_000).default(60),
    AUTH_IP_RATE_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86_400).default(60),
    AUTH_INVITE_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(7),
    AUTH_SESSION_TOUCH_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
    CURRENT_PRIVACY_VERSION: z.string().min(1).max(64),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().min(1).default('Linger <no-reply@linger.local>'),
  })
  .strict();

export type AuthConfig = z.infer<typeof authConfigSchema>;

export function loadConfig(environment: NodeJS.ProcessEnv = runtimeEnvironment()): AppConfig {
  const result = configSchema.safeParse({
    NODE_ENV: environment.NODE_ENV,
    HOST: environment.HOST,
    PORT: environment.PORT,
    LOG_LEVEL: environment.LOG_LEVEL,
    DATABASE_URL: environment.DATABASE_URL,
  });

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
      .join('; ');
    throw new Error(`环境配置无效：${issues}`);
  }

  return result.data;
}

export function loadAuthConfig(environment: NodeJS.ProcessEnv = runtimeEnvironment()): AuthConfig {
  const result = authConfigSchema.safeParse({
    AUTH_OTP_PEPPER: environment.AUTH_OTP_PEPPER,
    AUTH_SESSION_TTL_DAYS: environment.AUTH_SESSION_TTL_DAYS,
    AUTH_OTP_TTL_SECONDS: environment.AUTH_OTP_TTL_SECONDS,
    AUTH_OTP_MAX_ATTEMPTS: environment.AUTH_OTP_MAX_ATTEMPTS,
    AUTH_OTP_RESEND_SECONDS: environment.AUTH_OTP_RESEND_SECONDS,
    AUTH_OTP_HOURLY_LIMIT: environment.AUTH_OTP_HOURLY_LIMIT,
    AUTH_IP_RATE_MAX: environment.AUTH_IP_RATE_MAX,
    AUTH_IP_RATE_WINDOW_SECONDS: environment.AUTH_IP_RATE_WINDOW_SECONDS,
    AUTH_INVITE_TTL_DAYS: environment.AUTH_INVITE_TTL_DAYS,
    AUTH_SESSION_TOUCH_SECONDS: environment.AUTH_SESSION_TOUCH_SECONDS,
    CURRENT_PRIVACY_VERSION: environment.CURRENT_PRIVACY_VERSION,
    SMTP_HOST: environment.SMTP_HOST,
    SMTP_PORT: environment.SMTP_PORT,
    SMTP_SECURE: environment.SMTP_SECURE,
    SMTP_USER: environment.SMTP_USER,
    SMTP_PASSWORD: environment.SMTP_PASSWORD,
    MAIL_FROM: environment.MAIL_FROM,
  });

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
      .join('; ');
    throw new Error(`认证配置无效：${issues}`);
  }

  return result.data;
}
