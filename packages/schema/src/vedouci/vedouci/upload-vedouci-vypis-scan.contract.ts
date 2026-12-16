import { defineEndpoint } from '@repo/schema/shared';

import { vedouciTurnusAssignmentSchema, vedouciTurnusParamsSchema } from './vedouci.resource.ts';

export const uploadVedouciVypisScanEndpoint = defineEndpoint({
  method: 'POST',
  path: '/vedouci/:vedouciId/turnusy/:turnusId/vypis/file',
  params: vedouciTurnusParamsSchema,
  upload: true,
  response: vedouciTurnusAssignmentSchema,
});
