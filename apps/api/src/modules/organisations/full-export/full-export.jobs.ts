import { z } from 'zod';

import { defineJob } from '../../../core/jobs/job.ts';

// Immediately notifies one Owner of the Organisation that a full Organisation export was requested.
export const sendFullExportAlertJob = defineJob({
  name: 'organisations.full-export-alert',
  scope: 'organisation',
  payload: z.object({
    recipientId: z.uuid(),
    requestedByAdminId: z.uuid(),
    requestedAt: z.iso.datetime(),
  }),
});

// Builds the full Organisation encrypted ZIP archive using short batched DB transactions (Neon-safe).
export const buildOrganisationFullExportJob = defineJob({
  name: 'organisations.full-export-build',
  scope: 'organisation',
  manualUnitOfWork: true,
  attempts: 1,
  alertWhenFailed: true,
  payload: z.object({
    exportId: z.uuid(),
  }),
});
