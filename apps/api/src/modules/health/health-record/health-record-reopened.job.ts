import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Emails one legal guardian that a child's Health record was reopened; the optional admin note is read and
// decrypted from the database inside the job so no personal or clinical data ever sits in Redis.
export const sendHealthRecordReopenedJob = defineJob({
  name: 'health.record-reopened',
  scope: 'organisation',
  payload: z.object({
    participantId: z.uuid(),
    guardian: z.number().int().min(1).max(2),
  }),
});
