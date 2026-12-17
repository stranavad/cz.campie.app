import { z } from 'zod';

export const API_KEY_PREFIX = 'cmp_';
export const API_KEY_DISPLAY_PREFIX_LENGTH = 12;
export const API_KEY_MAX_RETURN_ORIGINS = 20;

export const API_KEY_ERROR_CODES = ['api_key_revoked', 'api_key_origin_invalid'] as const;

export type ApiKeyErrorCode = (typeof API_KEY_ERROR_CODES)[number];

// Metadata of an Organisation-scoped API key; never carries the plaintext secret or hash.
export const apiKeySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(100),
  keyPrefix: z.string().min(1),
  allowedReturnOrigins: z.array(z.string()),
  lastUsedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export type ApiKey = z.infer<typeof apiKeySchema>;

// Returned once on creation so the Owner can copy the full secret.
export const createdApiKeySchema = apiKeySchema.extend({
  secret: z.string().min(1),
});

export type CreatedApiKey = z.infer<typeof createdApiKeySchema>;
