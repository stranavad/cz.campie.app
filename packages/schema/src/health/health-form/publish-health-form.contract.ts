import type { z } from 'zod';

import { campParamsSchema } from '@repo/schema/camps';
import { defineEndpoint } from '@repo/schema/shared';

import { healthFormPublishImpactSchema, healthFormVersionSchema } from './health-form.resource.ts';

export const publishHealthFormResponseSchema = healthFormVersionSchema.extend(healthFormPublishImpactSchema.shape);

export type PublishHealthFormResponse = z.infer<typeof publishHealthFormResponseSchema>;

// Publishes a Camp's Health record draft as its next immutable version, returning the version together with
// the impact counts (inProgressCount, filledCount), audited. Camp settings write.
export const publishHealthFormEndpoint = defineEndpoint({
  method: 'POST',
  path: '/camps/:campId/health-form/publish',
  params: campParamsSchema,
  response: publishHealthFormResponseSchema,
});
