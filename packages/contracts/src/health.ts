import { z } from 'zod';

export const liveHealthResponseSchema = z
  .object({
    status: z.literal('ok'),
    requestId: z.string().min(1),
  })
  .strict();

export const readyHealthResponseSchema = z
  .object({
    status: z.literal('ok'),
    checks: z
      .object({
        database: z.literal('ok'),
      })
      .strict(),
    requestId: z.string().min(1),
  })
  .strict();

export type LiveHealthResponse = z.infer<typeof liveHealthResponseSchema>;
export type ReadyHealthResponse = z.infer<typeof readyHealthResponseSchema>;
