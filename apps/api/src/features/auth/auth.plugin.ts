import type { preHandlerHookHandler } from 'fastify';

import { AuthError } from './auth.errors.js';
import { sendAuthProblem } from './auth.problem.js';
import type { AuthService } from './auth.service.js';

function parseBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  const match = /^Bearer ([A-Za-z0-9_-]{32,})$/.exec(header);
  return match?.[1] ?? null;
}

export function createAuthGuard(service: AuthService): preHandlerHookHandler {
  return async (request, reply) => {
    const token = parseBearerToken(request.headers.authorization);
    if (!token) {
      return sendAuthProblem(request, reply, AuthError.unauthenticated());
    }
    try {
      request.authContext = await service.authenticate(token);
    } catch (error) {
      if (error instanceof AuthError) {
        return sendAuthProblem(request, reply, error);
      }
      throw error;
    }
  };
}
