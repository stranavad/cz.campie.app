import { z } from 'zod';

import { fileLinkSchema } from '@repo/schema/files';

export const ORGANISATION_FULL_EXPORT_STATUSES = ['pending', 'ready', 'failed', 'expired'] as const;

export type OrganisationFullExportStatus = (typeof ORGANISATION_FULL_EXPORT_STATUSES)[number];

export const FULL_EXPORT_ERROR_CODES = ['step_up_invalid', 'step_up_throttled', 'full_export_in_progress'] as const;

export type FullExportErrorCode = (typeof FULL_EXPORT_ERROR_CODES)[number];

// One Owner's full Organisation export job and its short-lived encrypted ZIP download link once ready.
export const organisationFullExportSchema = z.object({
  id: z.uuid(),
  status: z.enum(ORGANISATION_FULL_EXPORT_STATUSES),
  sizeBytes: z.number().int().nonnegative().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  file: fileLinkSchema.nullable(),
});

export type OrganisationFullExport = z.infer<typeof organisationFullExportSchema>;
