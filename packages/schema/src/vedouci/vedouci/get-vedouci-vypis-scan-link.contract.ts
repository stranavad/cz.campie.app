import { fileLinkSchema } from '@repo/schema/files';
import { defineEndpoint } from '@repo/schema/shared';

import { vedouciTurnusParamsSchema } from './vedouci.resource.ts';

export const getVedouciVypisScanLinkEndpoint = defineEndpoint({
  method: 'POST',
  path: '/vedouci/:vedouciId/turnusy/:turnusId/vypis/file/link',
  params: vedouciTurnusParamsSchema,
  response: fileLinkSchema,
});
