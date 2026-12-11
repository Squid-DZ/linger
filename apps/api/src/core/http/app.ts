import { randomUUID } from 'node:crypto';

import { problemDetailsSchema } from '@linger/contracts';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyError } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';

import { healthRoutes } from '../../features/health/health.routes.js';
import { AuthError } from '../../features/auth/auth.errors.js';
import { createAuthGuard } from '../../features/auth/auth.plugin.js';
import { authRoutes } from '../../features/auth/auth.routes.js';
import type { AuthService } from '../../features/auth/auth.service.js';
import type { AppConfig } from '../config/env.js';
import type { DatabaseProbe } from '../db/database.js';

export interface CreateAppOptions {
  config: AppConfig;
  database?: DatabaseProbe | undefined;
  auth?: {
    service: AuthService;
    ipRateMax: number;
    ipRateWindowMs: number;
  };
}

export const authLogRedactionPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'code',
  'password',
  'SMTP_PASSWORD',
] as const;

function requestId(request: { headers: Record<string, string | string[] | undefined> }): string {
  const incoming = request.headers['x-request-id'];
  return typeof incoming === 'string' &&
    incoming.length > 0 &&
    incoming.length <= 128 &&
    /^[A-Za-z0-9._:-]+$/.test(incoming)
    ? incoming
    : randomUUID();
}

export async function createApp({ config, database, auth }: CreateAppOptions) {
  const app = Fastify({
    logger:
      config.NODE_ENV === 'test'
        ? false
        : {
            level: config.LOG_LEVEL,
            redact: [...authLogRedactionPaths],
          },
    genReqId: requestId,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Request-ID', request.id);
    return payload;
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Linger API',
        description: 'Linger 私人日记与记忆应用 REST API',
        version: '1.0.0',
      },
      servers: [{ url: '/api/v1' }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  if (config.NODE_ENV !== 'production') {
    await app.register(swaggerUi, {
      routePrefix: '/api/v1/docs',
    });
  }

  if (auth) {
    await app.register(rateLimit, {
      global: false,
      errorResponseBuilder: (request) => ({
        type: 'urn:linger:problem:rate-limited',
        title: '请求过于频繁',
        status: 429,
        detail: '请稍后再试',
        instance: request.url,
        code: 'rate_limited',
        requestId: request.id,
      }),
    });
    await app.register(authRoutes, {
      prefix: '/api/v1',
      service: auth.service,
      guard: createAuthGuard(auth.service),
      ipRateMax: auth.ipRateMax,
      ipRateWindowMs: auth.ipRateWindowMs,
    });
  }

  await app.register(healthRoutes, {
    prefix: '/api/v1',
    database,
  });

  app.setNotFoundHandler(async (request, reply) =>
    reply
      .code(404)
      .type('application/problem+json')
      .send(
        problemDetailsSchema.parse({
          type: 'urn:linger:problem:not-found',
          title: '资源不存在',
          status: 404,
          detail: '请求的资源不存在',
          instance: request.url,
          code: 'not_found',
          requestId: request.id,
        }),
      ),
  );

  app.setErrorHandler((error: FastifyError, request, reply) => {
    const authError = error as FastifyError & Partial<AuthError>;
    if (error instanceof AuthError || authError.isAuthError === true) {
      return reply
        .code(authError.status ?? 401)
        .type('application/problem+json')
        .send(
          problemDetailsSchema.parse({
            type: `urn:linger:problem:${(authError.code ?? 'unauthenticated').replaceAll('_', '-')}`,
            title: authError.title ?? '需要登录',
            status: authError.status ?? 401,
            detail: authError.detail ?? '当前会话无效或已过期',
            instance: request.url,
            code: authError.code ?? 'unauthenticated',
            requestId: request.id,
          }),
        );
    }

    if (error.statusCode === 429) {
      return reply
        .code(429)
        .type('application/problem+json')
        .send(
          problemDetailsSchema.parse({
            type: 'urn:linger:problem:rate-limited',
            title: '请求过于频繁',
            status: 429,
            detail: '请稍后再试',
            instance: request.url,
            code: 'rate_limited',
            requestId: request.id,
          }),
        );
    }

    if (error.validation) {
      return reply
        .code(400)
        .type('application/problem+json')
        .send(
          problemDetailsSchema.parse({
            type: 'urn:linger:problem:validation-error',
            title: '请求数据无效',
            status: 400,
            detail: '请求未通过结构校验',
            instance: request.url,
            code: 'validation_error',
            requestId: request.id,
          }),
        );
    }

    request.log.error({ error }, '未处理的服务端错误');

    return reply
      .code(500)
      .type('application/problem+json')
      .send(
        problemDetailsSchema.parse({
          type: 'urn:linger:problem:internal-error',
          title: '服务端错误',
          status: 500,
          detail: '服务器暂时无法完成请求',
          instance: request.url,
          code: 'internal_error',
          requestId: request.id,
        }),
      );
  });

  return app;
}
