import type { InferInsertModel, InferSelectModel } from 'drizzle-orm';

import type { WebhookDelivery, WebhookLastDelivery } from '@repo/schema/organisations';
import type {
  WebhookActorKind,
  WebhookActorSource,
  WebhookDeliveryErrorCode,
  WebhookDeliveryStatus,
  WebhookEventType,
  WebhookPayloadLevel,
} from '@repo/schema/webhooks';

import type { WebhookDeliveryEventMetadata } from '../../../db/organisations/webhook-deliveries.ts';
import type { webhookDeliveries } from '../../../db/schema.ts';

export type WebhookDeliverySelectModel = InferSelectModel<typeof webhookDeliveries>;
export type WebhookDeliveryInsertModel = InferInsertModel<typeof webhookDeliveries>;

export class WebhookDeliveryEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly webhookId: string;
  public readonly eventId: string;
  public readonly eventType: WebhookEventType;
  public readonly actorKind: WebhookActorKind;
  public readonly actorSource: WebhookActorSource | null;
  public readonly campId: string | null;
  public readonly registrationId: string | null;
  public readonly targetType: string;
  public readonly targetId: string;
  public readonly eventMetadata: WebhookDeliveryEventMetadata | null;
  public readonly payloadLevel: WebhookPayloadLevel;
  public readonly includedDownloadUrls: boolean;
  public readonly status: WebhookDeliveryStatus;
  public readonly attempts: number;
  public readonly httpStatus: number | null;
  public readonly latencyMs: number | null;
  public readonly errorCode: WebhookDeliveryErrorCode | null;
  public readonly responseSnippet: string | null;
  public readonly nextRetryAt: Date | null;
  public readonly completedAt: Date | null;
  public readonly createdAt: Date;

  constructor(row: WebhookDeliverySelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.webhookId = row.webhookId;
    this.eventId = row.eventId;
    this.eventType = row.eventType;
    this.actorKind = row.actorKind;
    this.actorSource = row.actorSource;
    this.campId = row.campId;
    this.registrationId = row.registrationId;
    this.targetType = row.targetType;
    this.targetId = row.targetId;
    this.eventMetadata = row.eventMetadata;
    this.payloadLevel = row.payloadLevel;
    this.includedDownloadUrls = row.includedDownloadUrls;
    this.status = row.status;
    this.attempts = row.attempts;
    this.httpStatus = row.httpStatus;
    this.latencyMs = row.latencyMs;
    this.errorCode = row.errorCode;
    this.responseSnippet = row.responseSnippet;
    this.nextRetryAt = row.nextRetryAt;
    this.completedAt = row.completedAt;
    this.createdAt = row.createdAt;
  }

  toDto(): WebhookDelivery {
    return {
      id: this.id,
      webhookId: this.webhookId,
      eventId: this.eventId,
      eventType: this.eventType,
      actorKind: this.actorKind,
      actorSource: this.actorSource,
      campId: this.campId,
      targetType: this.targetType,
      targetId: this.targetId,
      payloadLevel: this.payloadLevel,
      includedDownloadUrls: this.includedDownloadUrls,
      status: this.status,
      attempts: this.attempts,
      httpStatus: this.httpStatus,
      latencyMs: this.latencyMs,
      errorCode: this.errorCode,
      responseSnippet: this.responseSnippet,
      nextRetryAt: this.nextRetryAt?.toISOString() ?? null,
      completedAt: this.completedAt?.toISOString() ?? null,
      createdAt: this.createdAt.toISOString(),
    };
  }

  toLastDelivery(): WebhookLastDelivery {
    return {
      id: this.id,
      eventType: this.eventType,
      status: this.status,
      httpStatus: this.httpStatus,
      errorCode: this.errorCode,
      latencyMs: this.latencyMs,
      createdAt: this.createdAt.toISOString(),
      completedAt: this.completedAt?.toISOString() ?? null,
    };
  }
}
