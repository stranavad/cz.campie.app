import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import {
  WEBHOOK_DELIVERY_STATUSES,
  type WebhookActorKind,
  type WebhookActorSource,
  type WebhookDeliveryErrorCode,
  type WebhookEventType,
} from '@repo/schema/webhooks';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { webhookPayloadLevel, webhooks } from './webhooks.ts';

export const webhookDeliveryStatus = p.pgEnum('webhook_delivery_status', WEBHOOK_DELIVERY_STATUSES);

export interface WebhookDeliveryEventMetadata {
  readonly fromTurnusId?: string;
  readonly participantId?: string;
  readonly medicationCount?: number;
}

// 14-day metadata-only Webhook delivery log; never stores serialized PII payloads or secrets.
export const webhookDeliveries = p.snakeCase.table.withRLS(
  'webhook_deliveries',
  {
    id: id(),
    organisationId: organisationId(),
    webhookId: p.uuid().notNull(),
    eventId: p.uuid().notNull(),
    eventType: p.text().$type<WebhookEventType>().notNull(),
    actorKind: p.text().$type<WebhookActorKind>().notNull(),
    actorSource: p.text().$type<WebhookActorSource>(),
    campId: p.uuid(),
    registrationId: p.uuid(),
    targetType: p.text().notNull(),
    targetId: p.uuid().notNull(),
    eventMetadata: p.jsonb().$type<WebhookDeliveryEventMetadata>(),
    payloadLevel: webhookPayloadLevel().notNull(),
    includedDownloadUrls: p.boolean().notNull(),
    status: webhookDeliveryStatus().notNull().default('pending'),
    attempts: p.integer().notNull().default(0),
    httpStatus: p.integer(),
    latencyMs: p.integer(),
    errorCode: p.text().$type<WebhookDeliveryErrorCode>(),
    responseSnippet: p.text(),
    nextRetryAt: p.timestamp({ withTimezone: true }),
    completedAt: p.timestamp({ withTimezone: true }),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p
      .foreignKey({
        name: 'webhook_deliveries_webhooks_fkey',
        columns: [table.organisationId, table.webhookId],
        foreignColumns: [webhooks.organisationId, webhooks.id],
      })
      .onDelete('cascade'),
    p
      .index('webhook_deliveries_webhook_created_idx')
      .on(table.organisationId, table.webhookId, table.createdAt.desc(), table.id.desc()),
    p.index('webhook_deliveries_target_idx').on(table.organisationId, table.targetType, table.targetId),
    p.index('webhook_deliveries_registration_idx').on(table.organisationId, table.registrationId),
    p.index('webhook_deliveries_created_at_idx').on(table.createdAt),
    p.check(
      'webhook_deliveries_snippet_length',
      sql`${table.responseSnippet} IS NULL OR char_length(${table.responseSnippet}) <= 1024`,
    ),
    organisationPolicy(),
  ],
);
