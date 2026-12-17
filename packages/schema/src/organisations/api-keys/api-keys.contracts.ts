import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { API_KEY_MAX_RETURN_ORIGINS, apiKeySchema, createdApiKeySchema } from './api-key.resource.ts';

const apiKeyNameSchema = z.string().trim().min(1).max(100);
const allowedReturnOriginsSchema = z.array(z.string().trim().min(1)).max(API_KEY_MAX_RETURN_ORIGINS);

// List the current Organisation's API keys (metadata only, newest first); Owners only.
export const listApiKeysEndpoint = defineEndpoint({
  method: 'GET',
  path: '/organisation/api-keys',
  response: z.array(apiKeySchema),
});

export const createApiKeyBodySchema = z.object({
  name: apiKeyNameSchema,
  allowedReturnOrigins: allowedReturnOriginsSchema.default([]),
});

export type CreateApiKeyBody = z.infer<typeof createApiKeyBodySchema>;

// Create a named API key; returns the plaintext secret once; audited; Owners only.
export const createApiKeyEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation/api-keys',
  body: createApiKeyBodySchema,
  response: createdApiKeySchema,
});

export const apiKeyParamsSchema = z.object({
  apiKeyId: z.uuid(),
});

export type ApiKeyParams = z.infer<typeof apiKeyParamsSchema>;

export const updateApiKeyBodySchema = z
  .object({
    name: apiKeyNameSchema.optional(),
    allowedReturnOrigins: allowedReturnOriginsSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.allowedReturnOrigins !== undefined, {
    message: 'api_key_update_empty',
  });

export type UpdateApiKeyBody = z.infer<typeof updateApiKeyBodySchema>;

// Update name and/or allowed return origins on an active API key; audited; Owners only.
export const updateApiKeyEndpoint = defineEndpoint({
  method: 'PATCH',
  path: '/organisation/api-keys/:apiKeyId',
  params: apiKeyParamsSchema,
  body: updateApiKeyBodySchema,
  response: apiKeySchema,
});

// Permanently revoke an API key; audited; Owners only.
export const revokeApiKeyEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/organisation/api-keys/:apiKeyId',
  params: apiKeyParamsSchema,
  response: apiKeySchema,
});
