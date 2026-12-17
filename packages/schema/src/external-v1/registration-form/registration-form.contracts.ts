import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { externalV1CampSlugParamsSchema } from '../camps/camps.contracts.ts';
import { externalV1RegistrationFormSchema } from '../resolved-form/resolved-form.resource.ts';

export const externalV1GetRegistrationFormEndpoint = defineEndpoint({
  method: 'GET',
  path: '/v1/camps/:campSlug/registration-form',
  params: externalV1CampSlugParamsSchema,
  response: externalV1RegistrationFormSchema,
});

export const EXTERNAL_V1_DECLARATION_FILE_PATH = '/v1/camps/:campSlug/declarations/:declarationId/file' as const;

export const externalV1DeclarationFileParamsSchema = z.object({
  campSlug: z.string().trim().min(1).max(100),
  declarationId: z.uuid(),
});

export type ExternalV1DeclarationFileParams = z.infer<typeof externalV1DeclarationFileParamsSchema>;
