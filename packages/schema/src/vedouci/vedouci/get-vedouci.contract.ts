import { defineEndpoint } from '@repo/schema/shared';

import { vedouciDetailSchema, vedouciParamsSchema } from './vedouci.resource.ts';

export const getVedouciEndpoint = defineEndpoint({
  method: 'GET',
  path: '/vedouci/:vedouciId',
  params: vedouciParamsSchema,
  response: vedouciDetailSchema,
});
