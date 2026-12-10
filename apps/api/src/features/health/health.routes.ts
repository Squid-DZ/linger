import {
  liveHealthResponseSchema,
  problemDetailsSchema,
  readyHealthResponseSchema,
  type ProblemDetails,
} from '@linger/contracts';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import type { DatabaseProbe } from '../../core/db/database.js';

export interface HealthRoutesOptions {
  database?: DatabaseProbe | undefined;
}

function readinessProblem(requestUrl: string, requestId: string): ProblemDetails {
  return problemDetailsSchema.parse({
    type: 'urn:linger:problem:not-ready',
    title: '服务尚未就绪',
    status: 503,
    detail: '数据库当前不可用',
    instance: requestUrl,
    code: 'not_ready',
    requestId,
  });
}

export const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (app, options) => {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    '/health/live',
    {
      schema: {
        tags: ['健康检查'],
        operationId: 'getLiveness',
        response: {
          200: liveHealthResponseSchema,
        },
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      return {
        status: 'ok' as const,
        requestId: request.id,
      };
    },
  );

  routes.get(
    '/health/ready',
    {
      schema: {
        tags: ['健康检查'],
        operationId: 'getReadiness',
        response: {
          200: readyHealthResponseSchema,
          503: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      let databaseReady = false;

      if (options.database) {
        try {
          databaseReady = await options.database.check();
        } catch {
          databaseReady = false;
        }
      }

      if (!databaseReady) {
        return reply
          .code(503)
          .type('application/problem+json')
          .send(readinessProblem(request.url, request.id));
      }

      return {
        status: 'ok' as const,
        checks: {
          database: 'ok' as const,
        },
        requestId: request.id,
      };
    },
  );
};
