import { z } from 'zod';

import { defineEndpoint, requiredText } from '@repo/schema/shared';

import { MAX_ODDIL_NAME_LENGTH, oddilParamsSchema, oddilSchema } from './oddil.resource.ts';

export const updateOddilBodySchema = z.object({
  name: requiredText(MAX_ODDIL_NAME_LENGTH),
});

export type UpdateOddilBody = z.infer<typeof updateOddilBodySchema>;

// Renames an Oddíl in a Turnus, audited; Oddíly write.
export const updateOddilEndpoint = defineEndpoint({
  method: 'PATCH',
  path: '/turnusy/:turnusId/oddily/:oddilId',
  params: oddilParamsSchema,
  body: updateOddilBodySchema,
  response: oddilSchema,
});
