import { defineEndpoint } from '@repo/schema/shared';

import { vedouciTurnusAssignmentSchema, vedouciTurnusParamsSchema } from './vedouci.resource.ts';

export const deleteVedouciVypisScanEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/vedouci/:vedouciId/turnusy/:turnusId/vypis/file',
  params: vedouciTurnusParamsSchema,
  response: vedouciTurnusAssignmentSchema,
});
