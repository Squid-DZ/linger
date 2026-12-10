import { z } from 'zod';

export const problemDetailsSchema = z
  .object({
    type: z.string().min(1),
    title: z.string().min(1),
    status: z.number().int().min(400).max(599),
    detail: z.string().min(1).optional(),
    instance: z.string().min(1).optional(),
    code: z.string().min(1),
    requestId: z.string().min(1),
  })
  .strict();

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
