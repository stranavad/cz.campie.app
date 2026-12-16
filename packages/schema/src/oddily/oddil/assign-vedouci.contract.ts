import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { oddilVedouciParamsSchema } from './oddil.resource.ts';

export const assignVedouciBodySchema = z.object({
  oddilId: z.uuid().nullable(),
});

export type AssignVedouciBody = z.infer<typeof assignVedouciBodySchema>;

export const assignVedouciResponseSchema = z.object({
  vedouciId: z.uuid(),
  oddilId: z.uuid().nullable(),
});

export type AssignVedouciResponse = z.infer<typeof assignVedouciResponseSchema>;

export const assignVedouciToOddilEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/turnusy/:turnusId/oddily/vedouci/:vedouciId/assignment',
  params: oddilVedouciParamsSchema,
  body: assignVedouciBodySchema,
  response: assignVedouciResponseSchema,
});
