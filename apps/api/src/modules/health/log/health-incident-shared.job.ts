import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Emails one legal guardian that a Health incident was shared in the portal; strictly carries ids only so no
// personal or clinical data ever sits in Redis.
export const sendHealthIncidentSharedJob = defineJob({
  name: 'health.incident-shared',
  scope: 'organisation',
  payload: z.object({
    incidentId: z.uuid(),
    guardianId: z.uuid(),
  }),
});
