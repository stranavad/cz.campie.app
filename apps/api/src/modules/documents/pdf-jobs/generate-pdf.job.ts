import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Renders a short-lived generated PDF (E11 generated documents, E15 printouts, E16 Camp letter batches)
// asynchronously and stores it encrypted via FileService.
export const generatePdfJob = defineJob({
  name: 'documents.generate-pdf',
  scope: 'organisation',
  alertWhenFailed: true,
  payload: z.object({ jobId: z.uuid() }),
});
