import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { organisationFullExportSchema } from './full-export.resource.ts';

// Fresh step-up verification required before exporting the entire Organisation: a current TOTP code when
// the requesting Owner has two-step login enabled, or current password re-entry otherwise.
export const startOrganisationFullExportBodySchema = z
  .object({
    password: z.string().min(1).max(200).optional(),
    totpCode: z.string().trim().min(1).max(20).optional(),
  })
  .refine((body) => body.password !== undefined || body.totpCode !== undefined, {
    message: 'full_export_step_up_required',
  });

export type StartOrganisationFullExportBody = z.infer<typeof startOrganisationFullExportBodySchema>;

// Starts an asynchronous full Organisation export after fresh step-up verification; Owners only.
export const startOrganisationFullExportEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation/full-export',
  body: startOrganisationFullExportBodySchema,
  response: organisationFullExportSchema,
});

export const organisationFullExportParamsSchema = z.object({
  exportId: z.uuid(),
});

export type OrganisationFullExportParams = z.infer<typeof organisationFullExportParamsSchema>;

// Polls one full Organisation export requested by the signed-in Owner, refusing download links strictly past expiresAt.
export const getOrganisationFullExportEndpoint = defineEndpoint({
  method: 'GET',
  path: '/organisation/full-export/:exportId',
  params: organisationFullExportParamsSchema,
  response: organisationFullExportSchema,
});

// Lists recent full Organisation exports requested by the signed-in Owner; Owners only.
export const listOrganisationFullExportsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/organisation/full-export',
  response: z.array(organisationFullExportSchema),
});
