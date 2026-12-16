import { defineEndpoint } from '@repo/schema/shared';

import { vedouciDocumentSchema, vedouciParamsSchema } from './vedouci.resource.ts';

export const uploadVedouciDocumentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/vedouci/:vedouciId/documents',
  params: vedouciParamsSchema,
  upload: true,
  response: vedouciDocumentSchema,
});
