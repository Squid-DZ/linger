import {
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
import { AuthError } from './auth.errors.js';
import type { createAuthGuard } from './auth.plugin.js';
import { sendAuthProblem } from './auth.problem.js';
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
      try {
        const result = await options.service.requestChallenge(request.body.email);
        if (result.deliveryAttempted && !result.delivered) {
          request.log.error({ code: 'mail_delivery_failed' }, '验证码邮件投递失败');
        }
        return reply.code(202).send({ status: 'accepted' as const });
      } catch (error) {
        if (error instanceof AuthError) {
          return sendAuthProblem(request, reply, error);
        }
        throw error;
      }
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
      try {
        return reply.code(201).send(
          await options.service.createSession({
            email: request.body.email,
            code: request.body.code,
            privacyConsentVersion: request.body.privacyConsentVersion,
          }),
        );
      } catch (error) {
        if (error instanceof AuthError) {
          return sendAuthProblem(request, reply, error);
        }
        throw error;
      }
    },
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
