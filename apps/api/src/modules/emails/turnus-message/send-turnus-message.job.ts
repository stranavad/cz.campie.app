import { z } from 'zod';

import { BULK_MAIL_QUEUE, defineJob } from '../../../core/jobs/job.ts';

// Sends one persisted free-form Turnus message to one unique Guardian row, on the paced bulk mail queue.
// Payload holds ids only so no personal data reaches Redis.
export const sendTurnusMessageJob = defineJob({
  name: 'emails.send-turnus-message',
  scope: 'organisation',
  queue: BULK_MAIL_QUEUE,
  payload: z.object({
    messageId: z.uuid(),
    registrationGuardianId: z.uuid(),
  }),
});
