import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Sends one preview copy of a free-form Turnus message draft to the signed-in admin's own address.
// The draft is sealed with the Organisation's key so admin-typed text stays out of Redis.
export const sendTestTurnusMessageJob = defineJob({
  name: 'emails.send-test-turnus-message',
  scope: 'organisation',
  payload: z.object({
    turnusId: z.uuid(),
    adminId: z.uuid(),
    sealedDraft: z.base64(),
  }),
});
