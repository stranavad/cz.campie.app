import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Emails one Owner of the job's Organisation that a Turnus has passed its 6-month statutory retention date
// and still holds data ready for Post-Turnus cleanup.
export const turnusCleanupReminderJob = defineJob({
  name: 'camps.turnus-cleanup-reminder',
  scope: 'organisation',
  payload: z.object({
    turnusId: z.uuid(),
    ownerAdminId: z.uuid(),
  }),
});
