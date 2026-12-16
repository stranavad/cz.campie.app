import { z } from 'zod';

import { campParamsSchema } from '@repo/schema/camps';
import { fileLinkSchema } from '@repo/schema/files';
import { defineEndpoint } from '@repo/schema/shared';

// An export is built asynchronously by a job and expires 24 hours after it was started.
export const VEDOUCI_EXPORT_STATUSES = ['pending', 'ready', 'expired'] as const;

export type VedouciExportStatus = (typeof VEDOUCI_EXPORT_STATUSES)[number];

export const vedouciExportSchema = z.object({
  id: z.uuid(),
  status: z.enum(VEDOUCI_EXPORT_STATUSES),
  file: fileLinkSchema.nullable(),
});

export type VedouciExport = z.infer<typeof vedouciExportSchema>;

export const startVedouciExportBodySchema = z
  .object({
    turnusId: z.uuid().nullable().optional(),
    includeBirthNumber: z.boolean().default(false),
  })
  .default({ includeBirthNumber: false });

export type StartVedouciExportBody = z.infer<typeof startVedouciExportBodySchema>;

// Starts an asynchronous Excel export of a Camp's or Turnus's Vedoucí; Vedoucí read.
export const startVedouciExportEndpoint = defineEndpoint({
  method: 'POST',
  path: '/camps/:campId/vedouci/export',
  params: campParamsSchema,
  body: startVedouciExportBodySchema,
  response: vedouciExportSchema,
});

export const vedouciExportParamsSchema = z.object({ exportId: z.uuid() });

export type VedouciExportParams = z.infer<typeof vedouciExportParamsSchema>;

// Polls a Vedoucí Excel export started by the requesting admin, returning a 5-minute link once ready; Vedoucí read.
export const getVedouciExportEndpoint = defineEndpoint({
  method: 'GET',
  path: '/vedouci-exports/:exportId',
  params: vedouciExportParamsSchema,
  response: vedouciExportSchema,
});
