import { z } from 'zod';

import { campParamsSchema } from '@repo/schema/camps';
import { defineEndpoint } from '@repo/schema/shared';

import { completeByDaysBeforeStartSchema, healthFormDefinitionSchema } from './health-form-definition.ts';
import { healthFormSchema } from './health-form.resource.ts';

export const saveHealthFormDraftBodySchema = z.object({
  definition: healthFormDefinitionSchema,
  completeByDaysBeforeStart: completeByDaysBeforeStartSchema,
});

export type SaveHealthFormDraftBody = z.infer<typeof saveHealthFormDraftBodySchema>;

// Replaces a Camp's Health record draft and recommended complete-by days; guardians keep seeing the latest
// published version until the next publish. Camp settings write.
export const saveHealthFormDraftEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/camps/:campId/health-form/draft',
  params: campParamsSchema,
  body: saveHealthFormDraftBodySchema,
  response: healthFormSchema,
});
