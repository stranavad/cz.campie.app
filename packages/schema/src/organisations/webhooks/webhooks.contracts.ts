import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';
import {
  MAX_WEBHOOK_CUSTOM_HEADERS,
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_MAX_CUSTOM_HEADER_NAME_LENGTH,
  WEBHOOK_MAX_CUSTOM_HEADER_VALUE_LENGTH,
  WEBHOOK_MAX_URL_LENGTH,
  WEBHOOK_OPERATIONAL_EVENT_TYPES,
  WEBHOOK_PAYLOAD_LEVELS,
} from '@repo/schema/webhooks';

import {
  testWebhookResponseSchema,
  webhookDeliveryPageSchema,
  webhookDeliverySchema,
  webhookSchema,
  webhookWithSecretSchema,
} from './webhook.resource.ts';

const webhookNameSchema = z.string().trim().min(1).max(100);
const webhookUrlSchema = z.string().trim().min(1).max(WEBHOOK_MAX_URL_LENGTH);
const webhookEventsSchema = z
  .array(z.enum(WEBHOOK_OPERATIONAL_EVENT_TYPES))
  .min(1)
  .refine((events) => new Set(events).size === events.length, 'webhook_events_repeated');
const webhookCampIdsSchema = z
  .array(z.uuid())
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, 'webhook_camp_ids_repeated')
  .nullable();

export const webhookCustomHeaderInputSchema = z.object({
  name: z.string().min(1).max(WEBHOOK_MAX_CUSTOM_HEADER_NAME_LENGTH),
  value: z.string().min(1).max(WEBHOOK_MAX_CUSTOM_HEADER_VALUE_LENGTH),
});

export type WebhookCustomHeaderInput = z.infer<typeof webhookCustomHeaderInputSchema>;

const webhookCustomHeadersInputSchema = z.array(webhookCustomHeaderInputSchema).max(MAX_WEBHOOK_CUSTOM_HEADERS);

export const webhookParamsSchema = z.object({
  webhookId: z.uuid(),
});

export type WebhookParams = z.infer<typeof webhookParamsSchema>;

// List all Webhooks of the current Organisation (metadata only, newest first).
export const listWebhooksEndpoint = defineEndpoint({
  method: 'GET',
  path: '/organisation/webhooks',
  response: z.array(webhookSchema),
});

export const createWebhookBodySchema = z.object({
  name: webhookNameSchema,
  url: webhookUrlSchema,
  enabled: z.boolean().default(true),
  campIds: webhookCampIdsSchema.default(null),
  events: webhookEventsSchema,
  payloadLevel: z.enum(WEBHOOK_PAYLOAD_LEVELS).default('standard'),
  includeDownloadUrls: z.boolean().default(false),
  customHeaders: webhookCustomHeadersInputSchema.default([]),
  acknowledgeExternalTransfer: z.boolean().optional(),
});

export type CreateWebhookBody = z.infer<typeof createWebhookBodySchema>;

// Create a Webhook; returns the plaintext whsec_... signing secret once; audited.
export const createWebhookEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation/webhooks',
  body: createWebhookBodySchema,
  response: webhookWithSecretSchema,
});

export const updateWebhookBodySchema = z
  .object({
    name: webhookNameSchema.optional(),
    url: webhookUrlSchema.optional(),
    enabled: z.boolean().optional(),
    campIds: webhookCampIdsSchema.optional(),
    events: webhookEventsSchema.optional(),
    payloadLevel: z.enum(WEBHOOK_PAYLOAD_LEVELS).optional(),
    includeDownloadUrls: z.boolean().optional(),
    // When provided, replaces all stored custom headers (pass [] to clear); omit to keep existing headers.
    customHeaders: webhookCustomHeadersInputSchema.optional(),
    acknowledgeExternalTransfer: z.boolean().optional(),
  })
  .refine(
    (body) =>
      body.name !== undefined ||
      body.url !== undefined ||
      body.enabled !== undefined ||
      body.campIds !== undefined ||
      body.events !== undefined ||
      body.payloadLevel !== undefined ||
      body.includeDownloadUrls !== undefined ||
      body.customHeaders !== undefined,
    { message: 'webhook_update_empty' },
  );

export type UpdateWebhookBody = z.infer<typeof updateWebhookBodySchema>;

// Update a Webhook's settings; re-enabling resets failure counters; audited.
export const updateWebhookEndpoint = defineEndpoint({
  method: 'PATCH',
  path: '/organisation/webhooks/:webhookId',
  params: webhookParamsSchema,
  body: updateWebhookBodySchema,
  response: webhookSchema,
});

// Delete a Webhook and cancel any pending deliveries cleanly; audited.
export const deleteWebhookEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/organisation/webhooks/:webhookId',
  params: webhookParamsSchema,
});

// Rotate signing secret with a 24-hour dual-signing window; returns the new whsec_... secret once; audited.
export const rotateWebhookSecretEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation/webhooks/:webhookId/rotate-secret',
  params: webhookParamsSchema,
  status: 200,
  response: webhookWithSecretSchema,
});

// Immediately revoke the previous signing secret during a rotation window; audited.
export const revokeWebhookPreviousSecretEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation/webhooks/:webhookId/revoke-previous-secret',
  params: webhookParamsSchema,
  status: 200,
  response: webhookSchema,
});

export const listWebhookDeliveriesQuerySchema = z.object({
  status: z.enum(WEBHOOK_DELIVERY_STATUSES).optional(),
  eventType: z.enum(WEBHOOK_EVENT_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.uuid().optional(),
});

export type ListWebhookDeliveriesQuery = z.infer<typeof listWebhookDeliveriesQuerySchema>;

// Paginated 14-day metadata-only Delivery log for a Webhook.
export const listWebhookDeliveriesEndpoint = defineEndpoint({
  method: 'GET',
  path: '/organisation/webhooks/:webhookId/deliveries',
  params: webhookParamsSchema,
  query: listWebhookDeliveriesQuerySchema,
  response: webhookDeliveryPageSchema,
});

export const testWebhookBodySchema = z.object({
  eventType: z.enum(WEBHOOK_EVENT_TYPES).default('webhook.test'),
});

export type TestWebhookBody = z.infer<typeof testWebhookBodySchema>;

// Synchronously send a signed test event (clearly fake sample) and return HTTP status, latency and snippet.
export const testWebhookEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation/webhooks/:webhookId/test',
  params: webhookParamsSchema,
  body: testWebhookBodySchema,
  status: 200,
  response: testWebhookResponseSchema,
});

export const webhookDeliveryParamsSchema = z.object({
  webhookId: z.uuid(),
  deliveryId: z.uuid(),
});

export type WebhookDeliveryParams = z.infer<typeof webhookDeliveryParamsSchema>;

// Enqueue a fresh delivery attempt rebuilding the payload from PostgreSQL.
export const redeliverWebhookEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation/webhooks/:webhookId/deliveries/:deliveryId/redeliver',
  params: webhookDeliveryParamsSchema,
  status: 202,
  response: webhookDeliverySchema,
});
