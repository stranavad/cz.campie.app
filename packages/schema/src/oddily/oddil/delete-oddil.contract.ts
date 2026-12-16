import { defineEndpoint } from '@repo/schema/shared';

import { oddilParamsSchema } from './oddil.resource.ts';

// Deletes an Oddíl (cascading assignments back to Unassigned), audited; Oddíly write.
export const deleteOddilEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/turnusy/:turnusId/oddily/:oddilId',
  params: oddilParamsSchema,
});
