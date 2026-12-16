import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Renders a Participant's Potvrzení o účasti PDF and emails it to one legal guardian (1 or 2).
// One job per guardian so retries never duplicate mail to the other guardian and bounces stay per-address.
export const sendAttendanceConfirmationJob = defineJob({
  name: 'documents.send-attendance-confirmation',
  scope: 'organisation',
  payload: z.object({
    participantId: z.uuid(),
    guardian: z.number().int().min(1).max(2),
  }),
  alertWhenFailed: true,
});
