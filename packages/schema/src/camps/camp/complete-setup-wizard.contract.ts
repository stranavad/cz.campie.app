import { defineEndpoint } from '@repo/schema/shared';

import { campParamsSchema, campSchema } from './camp.resource.ts';

// Mark Wave 1 of the Camp Setup Wizard complete for a Camp; Camp settings write.
export const completeSetupWizardEndpoint = defineEndpoint({
  method: 'POST',
  path: '/camps/:campId/complete-setup-wizard',
  params: campParamsSchema,
  response: campSchema,
  status: 200,
});
