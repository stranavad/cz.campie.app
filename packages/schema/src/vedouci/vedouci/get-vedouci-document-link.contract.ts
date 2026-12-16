import { fileLinkSchema } from '@repo/schema/files';
import { defineEndpoint } from '@repo/schema/shared';

import { vedouciDocumentParamsSchema } from './vedouci.resource.ts';

export const getVedouciDocumentLinkEndpoint = defineEndpoint({
  method: 'POST',
  path: '/vedouci/:vedouciId/documents/:documentId/link',
  params: vedouciDocumentParamsSchema,
  response: fileLinkSchema,
});
