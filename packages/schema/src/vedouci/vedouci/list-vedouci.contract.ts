import { z } from 'zod';

import { campParamsSchema } from '@repo/schema/camps';
import { defineEndpoint } from '@repo/schema/shared';

import { vedouciRosterSchema } from './vedouci.resource.ts';

export const listVedouciQuerySchema = z.object({
  turnusId: z.uuid().optional(),
});

export type ListVedouciQuery = z.infer<typeof listVedouciQuerySchema>;

export const listVedouciEndpoint = defineEndpoint({
  method: 'GET',
  path: '/camps/:campId/vedouci',
  params: campParamsSchema,
  query: listVedouciQuerySchema,
  response: vedouciRosterSchema,
});
