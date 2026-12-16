import { defineEndpoint } from '@repo/schema/shared';

import { oddilBoardSchema, oddilTurnusParamsSchema } from './oddil.resource.ts';

// Full Oddíly board of a Turnus (ordered Oddíly and active Registered Participants); Oddíly read.
export const getOddilyBoardEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/oddily',
  params: oddilTurnusParamsSchema,
  response: oddilBoardSchema,
});
