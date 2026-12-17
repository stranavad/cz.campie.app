import { z } from 'zod';

import {
  WEBHOOK_ACTOR_KINDS,
  WEBHOOK_ACTOR_SOURCES,
  WEBHOOK_DELIVERY_ERROR_CODES,
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_OPERATIONAL_EVENT_TYPES,
  WEBHOOK_PAYLOAD_LEVELS,
} from '@repo/schema/webhooks';

export const WEBHOOK_ERROR_CODES = [
  'webhook_url_invalid',
  'webhook_headers_invalid',
  'webhook_limit_reached',
  'webhook_camp_not_found',
  'webhook_external_transfer_ack_required',
  'webhook_update_empty',
  'webhook_previous_secret_absent',
  'health_permission_required',
  'target_erased',
  'organisation_not_approved',
  'webhook_disabled',
] as const;

export type WebhookErrorCode = (typeof WEBHOOK_ERROR_CODES)[number];

export const webhookLastDeliverySchema = z.object({
  id: z.uuid(),
  eventType: z.enum(WEBHOOK_EVENT_TYPES),
  status: z.enum(WEBHOOK_DELIVERY_STATUSES),
  httpStatus: z.number().int().nullable(),
  errorCode: z.enum(WEBHOOK_DELIVERY_ERROR_CODES).nullable(),
  latencyMs: z.number().int().nonnegative().nullable(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});

export type WebhookLastDelivery = z.infer<typeof webhookLastDeliverySchema>;

// Metadata of an Organisation-scoped Webhook; never returns signing secrets or custom header values.
export const webhookSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(100),
  url: z.string(),
  enabled: z.boolean(),
  // Null means all Camps of the Organisation.
  campIds: z.array(z.uuid()).nullable(),
  events: z.array(z.enum(WEBHOOK_OPERATIONAL_EVENT_TYPES)).min(1),
  payloadLevel: z.enum(WEBHOOK_PAYLOAD_LEVELS),
  includeDownloadUrls: z.boolean(),
  // Write-only custom header names; saved values are never echoed back.
  customHeaderNames: z.array(z.string()),
  secretPrefix: z.string().min(1),
  // Non-null only while a 24-hour dual-secret rotation window is currently active.
  previousSecretExpiresAt: z.iso.datetime().nullable(),
  consecutiveFailures: z.number().int().nonnegative(),
  autoPausedAt: z.iso.datetime().nullable(),
  lastDelivery: webhookLastDeliverySchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Webhook = z.infer<typeof webhookSchema>;

// Returned once on creation or secret rotation so the Owner can copy the plaintext whsec_... secret.
export const webhookWithSecretSchema = z.object({
  webhook: webhookSchema,
  secret: z.string().min(1),
});

export type WebhookWithSecret = z.infer<typeof webhookWithSecretSchema>;

// Metadata-only 14-day Delivery log entry; never contains serialized PII payloads or secrets.
export const webhookDeliverySchema = z.object({
  id: z.uuid(),
  webhookId: z.uuid(),
  eventId: z.uuid(),
  eventType: z.enum(WEBHOOK_EVENT_TYPES),
  actorKind: z.enum(WEBHOOK_ACTOR_KINDS),
  actorSource: z.enum(WEBHOOK_ACTOR_SOURCES).nullable(),
  campId: z.uuid().nullable(),
  targetType: z.string(),
  targetId: z.uuid(),
  payloadLevel: z.enum(WEBHOOK_PAYLOAD_LEVELS),
  includedDownloadUrls: z.boolean(),
  status: z.enum(WEBHOOK_DELIVERY_STATUSES),
  attempts: z.number().int().nonnegative(),
  httpStatus: z.number().int().nullable(),
  latencyMs: z.number().int().nonnegative().nullable(),
  errorCode: z.enum(WEBHOOK_DELIVERY_ERROR_CODES).nullable(),
  responseSnippet: z.string().nullable(),
  nextRetryAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export type WebhookDelivery = z.infer<typeof webhookDeliverySchema>;

export const webhookDeliveryPageSchema = z.object({
  deliveries: z.array(webhookDeliverySchema),
  nextCursor: z.uuid().nullable(),
});

export type WebhookDeliveryPage = z.infer<typeof webhookDeliveryPageSchema>;

// Immediate result of an interactive Test webhook call.
export const testWebhookResponseSchema = z.object({
  ok: z.boolean(),
  deliveryId: z.uuid(),
  eventId: z.uuid(),
  eventType: z.enum(WEBHOOK_EVENT_TYPES),
  httpStatus: z.number().int().nullable(),
  latencyMs: z.number().int().nonnegative(),
  errorCode: z.enum(WEBHOOK_DELIVERY_ERROR_CODES).nullable(),
  responseSnippet: z.string().nullable(),
});

export type TestWebhookResponse = z.infer<typeof testWebhookResponseSchema>;
