import { z } from 'zod';

import { defineEndpoint, requiredText } from '@repo/schema/shared';

import { MAX_ODDIL_NAME_LENGTH, oddilSchema, oddilTurnusParamsSchema } from './oddil.resource.ts';

export const createOddilBodySchema = z.object({
  name: requiredText(MAX_ODDIL_NAME_LENGTH),
});

export type CreateOddilBody = z.infer<typeof createOddilBodySchema>;

// Creates an Oddíl at the end of a Turnus's list, audited; Oddíly write.
export const createOddilEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/oddily',
  params: oddilTurnusParamsSchema,
  body: createOddilBodySchema,
  response: oddilSchema,
});
