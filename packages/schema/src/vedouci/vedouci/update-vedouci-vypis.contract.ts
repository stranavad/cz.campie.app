import { z } from 'zod';

import { calendarDateSchema, defineEndpoint } from '@repo/schema/shared';

import { VYPIS_STATUSES } from '../vypis/vypis-validity.ts';
import { vedouciTurnusAssignmentSchema, vedouciTurnusParamsSchema } from './vedouci.resource.ts';

export const updateVedouciVypisBodySchema = z.object({
  status: z.enum(VYPIS_STATUSES),
  issueDate: calendarDateSchema.nullable().default(null),
});

export type UpdateVedouciVypisBody = z.infer<typeof updateVedouciVypisBodySchema>;

export const updateVedouciVypisEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/vedouci/:vedouciId/turnusy/:turnusId/vypis',
  params: vedouciTurnusParamsSchema,
  body: updateVedouciVypisBodySchema,
  response: vedouciTurnusAssignmentSchema,
});
