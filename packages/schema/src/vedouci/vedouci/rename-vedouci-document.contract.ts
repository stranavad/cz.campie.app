import { z } from 'zod';

import { defineEndpoint, requiredText } from '@repo/schema/shared';

import {
  MAX_VEDOUCI_DOCUMENT_NAME_LENGTH,
  vedouciDocumentParamsSchema,
  vedouciDocumentSchema,
} from './vedouci.resource.ts';

export const renameVedouciDocumentBodySchema = z.object({
  name: requiredText(MAX_VEDOUCI_DOCUMENT_NAME_LENGTH),
});

export type RenameVedouciDocumentBody = z.infer<typeof renameVedouciDocumentBodySchema>;

export const renameVedouciDocumentEndpoint = defineEndpoint({
  method: 'PATCH',
  path: '/vedouci/:vedouciId/documents/:documentId',
  params: vedouciDocumentParamsSchema,
  body: renameVedouciDocumentBodySchema,
  response: vedouciDocumentSchema,
});
