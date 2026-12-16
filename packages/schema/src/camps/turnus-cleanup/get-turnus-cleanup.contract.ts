import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { turnusCleanupPreviewSchema } from './turnus-cleanup.resource.ts';

export const turnusCleanupParamsSchema = z.object({
  turnusId: z.uuid(),
});

export type TurnusCleanupParams = z.infer<typeof turnusCleanupParamsSchema>;

// Owner only: preview Post-Turnus cleanup counts, 6-month statutory retention date and prior runs.
export const getTurnusCleanupEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/cleanup',
  params: turnusCleanupParamsSchema,
  response: turnusCleanupPreviewSchema,
});
