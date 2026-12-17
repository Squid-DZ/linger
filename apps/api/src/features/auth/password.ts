import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

// 固定版本的 Argon2id 参数，每次派生占用约 19 MiB。
function derivePassword(password: string, nonce: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: Buffer.from(password),
        nonce,
        memory: 19456,
        passes: 2,
        parallelism: 1,
        tagLength: 32,
      },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

// 每个账号独立加盐，版本标记用于识别后续参数变更。
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derivePassword(password, salt);
  return ['argon2id-v1', salt.toString('hex'), key.toString('hex')].join('$');
}

// 未知邮箱与无密码旧账号也执行相同开销的派生。
export async function verifyPassword(password: string, encoded: string | null): Promise<boolean> {
  const parts = encoded?.match(/^argon2id-v1\$([a-f0-9]{32})\$([a-f0-9]{64})$/);
  const key = await derivePassword(
    password,
    parts ? Buffer.from(parts[1]!, 'hex') : Buffer.alloc(16),
  );
  return !!parts && timingSafeEqual(key, Buffer.from(parts[2]!, 'hex'));
}
