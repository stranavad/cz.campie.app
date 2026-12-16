import { defineEndpoint } from '@repo/schema/shared';

import { vedouciParamsSchema } from './vedouci.resource.ts';

export const deleteVedouciEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/vedouci/:vedouciId',
  params: vedouciParamsSchema,
});
