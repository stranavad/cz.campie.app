import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { turnusCleanupParamsSchema } from './get-turnus-cleanup.contract.ts';
import { cleanupCategorySchema, turnusCleanupPreviewSchema } from './turnus-cleanup.resource.ts';

export const TURNUS_CLEANUP_ERROR_CODES = ['turnus_not_finished'] as const;

export type TurnusCleanupErrorCode = (typeof TURNUS_CLEANUP_ERROR_CODES)[number];

export const runTurnusCleanupBodySchema = z.object({
  categories: z
    .array(cleanupCategorySchema)
    .min(1, 'cleanup_categories_empty')
    .refine((items) => new Set(items).size === items.length, 'cleanup_categories_duplicate'),
});

export type RunTurnusCleanupBody = z.infer<typeof runTurnusCleanupBodySchema>;

// Owner only: delete selected categories of data for a Turnus, record the run and audit it.
export const runTurnusCleanupEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/cleanup',
  params: turnusCleanupParamsSchema,
  body: runTurnusCleanupBodySchema,
  response: turnusCleanupPreviewSchema,
  status: 200,
});
