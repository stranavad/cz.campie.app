import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Builds a Vedoucí Excel export and stores it encrypted via FileService.
export const exportVedouciJob = defineJob({
  name: 'vedouci.export',
  scope: 'organisation',
  payload: z.object({ exportId: z.uuid() }),
});
