import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { vedouciParamsSchema, vedouciTurnusAssignmentSchema } from './vedouci.resource.ts';

export const setVedouciTurnusyBodySchema = z.object({
  turnusIds: z.array(z.uuid()).max(100),
});

export type SetVedouciTurnusyBody = z.infer<typeof setVedouciTurnusyBodySchema>;

export const setVedouciTurnusyResponseSchema = z.array(vedouciTurnusAssignmentSchema);

export type SetVedouciTurnusyResponse = z.infer<typeof setVedouciTurnusyResponseSchema>;

export const setVedouciTurnusyEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/vedouci/:vedouciId/turnusy',
  params: vedouciParamsSchema,
  body: setVedouciTurnusyBodySchema,
  response: setVedouciTurnusyResponseSchema,
});
