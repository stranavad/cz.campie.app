import { defineEndpoint } from '@repo/schema/shared';

import { vedouciDocumentParamsSchema } from './vedouci.resource.ts';

export const deleteVedouciDocumentEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/vedouci/:vedouciId/documents/:documentId',
  params: vedouciDocumentParamsSchema,
});
