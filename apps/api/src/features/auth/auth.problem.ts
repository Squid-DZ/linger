import { problemDetailsSchema } from '@linger/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import type { AuthError } from './auth.errors.js';

export function sendAuthProblem(
  request: FastifyRequest,
  reply: FastifyReply,
  error: AuthError,
): FastifyReply {
  return reply
    .code(error.status)
    .type('application/problem+json')
    .send(
      problemDetailsSchema.parse({
        type: `urn:linger:problem:${error.code.replaceAll('_', '-')}`,
        title: error.title,
        status: error.status,
        detail: error.detail,
        instance: request.url,
        code: error.code,
        requestId: request.id,
      }),
    );
}
