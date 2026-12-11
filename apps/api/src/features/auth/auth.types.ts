import type { PublicUser } from '@linger/contracts';

export type AuthUser = PublicUser;

export interface AuthContext {
  sessionId: string;
  user: AuthUser;
}
