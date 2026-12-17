import { z } from 'zod';

import {
  WEBHOOK_ACTOR_KINDS,
  WEBHOOK_ACTOR_SOURCES,
  WEBHOOK_API_VERSION,
  type WebhookEventType,
  type WebhookPayloadLevel,
} from './webhook-constants.schema.ts';

export const webhookOrganisationSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  subdomain: z.string(),
});

export type WebhookOrganisationSummary = z.infer<typeof webhookOrganisationSummarySchema>;

export const webhookCampSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
});

export type WebhookCampSummary = z.infer<typeof webhookCampSummarySchema>;

export const webhookActorSchema = z.object({
  kind: z.enum(WEBHOOK_ACTOR_KINDS),
  source: z.enum(WEBHOOK_ACTOR_SOURCES).optional(),
});

export type WebhookActor = z.infer<typeof webhookActorSchema>;

// Metadata-only file descriptor used when download URLs are forbidden (e.g. health attachments on standard).
export const webhookFileMetadataSchema = z.object({
  fileId: z.uuid(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number().int().nonnegative(),
});

export type WebhookFileMetadata = z.infer<typeof webhookFileMetadataSchema>;

// File descriptor that optionally includes a freshly minted 15-minute signed download URL.
export const webhookFileSchema = webhookFileMetadataSchema.extend({
  downloadUrl: z.url().optional(),
  downloadUrlExpiresAt: z.iso.datetime().optional(),
});

export type WebhookFile = z.infer<typeof webhookFileSchema>;

export const webhookGuardianSummarySchema = z.object({
  position: z.number().int().min(1).max(2),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
});

export type WebhookGuardianSummary = z.infer<typeof webhookGuardianSummarySchema>;

export const webhookParticipantSummarySchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  birthDate: z.iso.date(),
});

export type WebhookParticipantSummary = z.infer<typeof webhookParticipantSummarySchema>;

/**
 * Build a strongly typed v1 Webhook envelope schema for a specific event type, payload level, and data schema.
 * @param eventType canonical v1 event type
 * @param payloadLevel payload sensitivity level
 * @param dataSchema Zod schema for the `data` field
 */
export function webhookEnvelopeSchema<
  TEvent extends WebhookEventType,
  TLevel extends WebhookPayloadLevel,
  TData extends z.ZodType,
>(eventType: TEvent, payloadLevel: TLevel, dataSchema: TData) {
  return z.object({
    apiVersion: z.literal(WEBHOOK_API_VERSION),
    eventId: z.uuid(),
    eventType: z.literal(eventType),
    occurredAt: z.iso.datetime(),
    payloadLevel: z.literal(payloadLevel),
    organisation: webhookOrganisationSummarySchema,
    camp: webhookCampSummarySchema.nullable(),
    actor: webhookActorSchema,
    data: dataSchema,
  });
}
