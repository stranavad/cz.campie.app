import { campParamsSchema } from '@repo/schema/camps';
import { defineEndpoint } from '@repo/schema/shared';

import { healthFormSchema } from './health-form.resource.ts';

// A Camp's Health record configuration for the admin builder; seeded lazily with Domino's defaults on first
// access. Camp settings read.
export const getHealthFormEndpoint = defineEndpoint({
  method: 'GET',
  path: '/camps/:campId/health-form',
  params: campParamsSchema,
  response: healthFormSchema,
});
