import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { vedouciFieldsSchema } from './create-vedouci.contract.ts';
import { vedouciDetailSchema, vedouciParamsSchema } from './vedouci.resource.ts';

export const updateVedouciBodySchema = vedouciFieldsSchema.partial();

export type UpdateVedouciBody = z.infer<typeof updateVedouciBodySchema>;

export const updateVedouciEndpoint = defineEndpoint({
  method: 'PATCH',
  path: '/vedouci/:vedouciId',
  params: vedouciParamsSchema,
  body: updateVedouciBodySchema,
  response: vedouciDetailSchema,
});
