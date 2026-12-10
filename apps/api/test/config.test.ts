import { describe, expect, it } from 'vitest';

import { loadConfig } from '../src/core/config/env.js';

describe('环境配置', () => {
  it('使用安全的本地默认值', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://linger:linger@localhost:5432/linger',
    });

    expect(config).toMatchObject({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 3000,
      LOG_LEVEL: 'info',
    });
  });

  it('接受合法覆盖值', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '4100',
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'postgresql://user:pass@db.example.test:5432/linger',
    });

    expect(config.PORT).toBe(4100);
    expect(config.NODE_ENV).toBe('test');
  });

  it('忽略系统环境中未声明的变量', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://linger:linger@localhost:5432/linger',
      PATH: 'C:\\Windows',
      RANDOM_SYSTEM_VALUE: 'ignored',
    });

    expect(config.PORT).toBe(3000);
  });

  it('拒绝无效端口且不回显秘密值', () => {
    const secret = 'postgresql://user:secret@localhost:5432/linger';
    let message = '';

    try {
      loadConfig({ PORT: '70000', DATABASE_URL: secret });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toMatch(/PORT/);
    expect(message).not.toContain('secret');
  });
});
