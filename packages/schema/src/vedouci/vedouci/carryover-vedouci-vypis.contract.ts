import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { vedouciTurnusAssignmentSchema, vedouciTurnusParamsSchema } from './vedouci.resource.ts';

export const carryoverVedouciVypisBodySchema = z.object({
  // Optional: when omitted, the API picks the most recent eligible Turnus assignment of the same Vedoucí.
  sourceTurnusId: z.uuid().optional(),
});

export type CarryoverVedouciVypisBody = z.infer<typeof carryoverVedouciVypisBodySchema>;

export const carryoverVedouciVypisEndpoint = defineEndpoint({
  method: 'POST',
  path: '/vedouci/:vedouciId/turnusy/:turnusId/carryover-vypis',
  params: vedouciTurnusParamsSchema,
  body: carryoverVedouciVypisBodySchema,
  response: vedouciTurnusAssignmentSchema,
});
