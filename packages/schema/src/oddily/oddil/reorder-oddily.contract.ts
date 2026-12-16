import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { oddilSchema, oddilTurnusParamsSchema } from './oddil.resource.ts';

export const reorderOddilyBodySchema = z.object({
  oddilIds: z.array(z.uuid()),
});

export type ReorderOddilyBody = z.infer<typeof reorderOddilyBodySchema>;

export const reorderOddilyResponseSchema = z.array(oddilSchema);

export type ReorderOddilyResponse = z.infer<typeof reorderOddilyResponseSchema>;

// Reorders all Oddíly in a Turnus to match the given id sequence, audited; Oddíly write.
export const reorderOddilyEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/turnusy/:turnusId/oddily/reorder',
  params: oddilTurnusParamsSchema,
  body: reorderOddilyBodySchema,
  response: reorderOddilyResponseSchema,
});
