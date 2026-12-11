import type { AuthContext } from './auth.types.js';

declare module 'fastify' {
  interface FastifyRequest {
    authContext?: AuthContext;
  }
}

export function getAuthContext(request: { authContext?: AuthContext }): AuthContext {
  if (!request.authContext) {
    throw new Error('认证上下文缺失');
  }
  return request.authContext;
}
