import {
  registrationVerificationSchema,
  registrationGrantSchema,
  registerUserSchema,
  updateNicknameSchema,
  createSessionRequestSchema,
  createSessionResponseSchema,
  emailVerificationChallengeAcceptedSchema,
  emailVerificationChallengeRequestSchema,
  problemDetailsSchema,
  publicUserSchema,
} from '@linger/contracts';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { getAuthContext } from './auth.context.js';
import type { createAuthGuard } from './auth.plugin.js';
import type { AuthService } from './auth.service.js';

export interface AuthRoutesOptions {
  service: AuthService;
  guard: ReturnType<typeof createAuthGuard>;
  ipRateMax: number;
  ipRateWindowMs: number;
}

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (app, options) => {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const rateLimit = {
    max: options.ipRateMax,
    timeWindow: options.ipRateWindowMs,
  };

  routes.post(
    '/email-verification-challenges',
    {
      config: { rateLimit },
      schema: {
        tags: ['认证'],
        operationId: 'requestEmailVerificationChallenge',
        body: emailVerificationChallengeRequestSchema,
        response: {
          202: emailVerificationChallengeAcceptedSchema,
          400: problemDetailsSchema,
          429: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await options.service.requestChallenge(
        request.body.email,
        request.body.purpose,
      );
      if (result.deliveryAttempted && !result.delivered) {
        request.log.error({ code: 'mail_delivery_failed' }, '验证码邮件投递失败');
      }
      return reply.code(202).send({ status: 'accepted' as const });
    },
  );

  routes.post(
    '/sessions',
    {
      config: { rateLimit },
      schema: {
        tags: ['认证'],
        operationId: 'createSession',
        body: createSessionRequestSchema,
        response: {
          201: createSessionResponseSchema,
          400: problemDetailsSchema,
          401: problemDetailsSchema,
          429: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      return reply.code(201).send(await options.service.createSession(request.body));
    },
  );

  const failures = {
    400: problemDetailsSchema,
    401: problemDetailsSchema,
    429: problemDetailsSchema,
  };
  routes.post(
    '/registration-verifications',
    {
      config: { rateLimit },
      schema: {
        tags: ['认证'],
        operationId: 'verifyRegistration',
        body: registrationVerificationSchema,
        response: { 201: registrationGrantSchema, ...failures },
      },
    },
    async (request, reply) => {
      const result = await options.service.verifyRegistration(request.body);
      return reply.code(201).send(result);
    },
  );
  routes.post(
    '/users',
    {
      config: { rateLimit },
      schema: {
        tags: ['用户'],
        operationId: 'registerUser',
        body: registerUserSchema,
        response: { 201: createSessionResponseSchema, ...failures },
      },
    },
    async (request, reply) => {
      const result = await options.service.register(request.body);
      return reply.code(201).send(result);
    },
  );
  // 用户身份只由鉴权钩子提供，请求体不能指定目标账号。
  routes.patch(
    '/users/me',
    {
      preHandler: options.guard,
      schema: {
        tags: ['用户'],
        operationId: 'updateNickname',
        security: [{ bearerAuth: [] }],
        body: updateNicknameSchema,
        response: { 200: publicUserSchema, 400: problemDetailsSchema, 401: problemDetailsSchema },
      },
    },
    async (request) =>
      options.service.updateNickname(getAuthContext(request), request.body.nickname),
  );

  routes.get(
    '/users/me',
    {
      preHandler: options.guard,
      schema: {
        tags: ['用户'],
        operationId: 'getCurrentUser',
        security: [{ bearerAuth: [] }],
        response: {
          200: publicUserSchema,
          401: problemDetailsSchema,
        },
      },
    },
    async (request) => getAuthContext(request).user,
  );

  routes.delete(
    '/sessions/current',
    {
      preHandler: options.guard,
      schema: {
        tags: ['认证'],
        operationId: 'revokeCurrentSession',
        security: [{ bearerAuth: [] }],
        response: {
          204: z.null(),
          401: problemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      await options.service.revokeCurrentSession(getAuthContext(request));
      return reply.code(204).send(null);
    },
  );
};
