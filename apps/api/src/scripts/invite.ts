import { normalizedEmailSchema } from '@linger/contracts';

import { loadConfig } from '../core/config/env.js';
import { createDatabase } from '../core/db/database.js';
import { AuthRepository } from '../features/auth/auth.repository.js';

type InvitationStatus = 'issued' | 'accepted' | 'revoked' | 'expired';

function readOption(args: string[], name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

function parseStatus(value: string | undefined): InvitationStatus | undefined {
  if (!value) {
    return undefined;
  }
  if (['issued', 'accepted', 'revoked', 'expired'].includes(value)) {
    return value as InvitationStatus;
  }
  throw new Error(`无效邀请状态：${value}`);
}

function writeJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  const config = loadConfig();
  const database = createDatabase(config.DATABASE_URL);
  const repository = new AuthRepository(database.pool);

  try {
    if (command === 'create') {
      const email = readOption(args, 'email');
      if (!email) {
        throw new Error('缺少 --email');
      }
      const normalizedEmail = normalizedEmailSchema.parse(email);

      const ttlDays = Number(
        args.includes('--expires-in-days')
          ? readOption(args, 'expires-in-days')
          : (process.env.AUTH_INVITE_TTL_DAYS ?? 7),
      );
      if (!Number.isInteger(ttlDays) || ttlDays < 1 || ttlDays > 365) {
        throw new Error('--expires-in-days 必须为 1-365 的整数');
      }

      const now = new Date();
      const result = await repository.createInvitation({
        email: normalizedEmail,
        source: 'cli',
        expiresAt: new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1_000),
        now,
      });
      writeJson({ ...result.invitation, reused: result.reused });
      return;
    }

    if (command === 'list') {
      writeJson(await repository.listInvitations(parseStatus(readOption(args, 'status'))));
      return;
    }

    if (command === 'revoke') {
      const id = readOption(args, 'id');
      if (!id) {
        throw new Error('缺少 --id');
      }
      const revoked = await repository.revokeInvitation(id, new Date());
      if (!revoked) {
        throw new Error('邀请不存在或不是 issued 状态');
      }
      writeJson({ ...revoked, revoked: true });
      return;
    }

    throw new Error('用法：invite.ts <create|list|revoke> [options]');
  } finally {
    await database.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
