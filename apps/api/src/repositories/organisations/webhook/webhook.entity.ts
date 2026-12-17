import type { InferInsertModel, InferSelectModel } from 'drizzle-orm';

import type { Webhook, WebhookLastDelivery } from '@repo/schema/organisations';
import type { WebhookOperationalEventType, WebhookPayloadLevel } from '@repo/schema/webhooks';

import type { Encrypted } from '../../../core/encryption/cipher.ts';
import type { webhooks } from '../../../db/schema.ts';

export type WebhookSelectModel = InferSelectModel<typeof webhooks>;
export type WebhookInsertModel = InferInsertModel<typeof webhooks>;

// Metadata-only snapshot of a Webhook for audit logs; never holds encrypted secrets or custom header values.
export interface WebhookAuditRow {
  readonly name: string;
  readonly url: string;
  readonly enabled: boolean;
  readonly campIds: string[] | null;
  readonly events: string[];
  readonly payloadLevel: WebhookPayloadLevel;
  readonly includeDownloadUrls: boolean;
  readonly customHeaderNames: string[];
  readonly secretPrefix: string;
  readonly previousSecretExpiresAt: Date | null;
  readonly autoPausedAt: Date | null;
}

export class WebhookEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly name: string;
  public readonly url: string;
  public readonly enabled: boolean;
  public readonly campIds: string[] | null;
  public readonly events: WebhookOperationalEventType[];
  public readonly payloadLevel: WebhookPayloadLevel;
  public readonly includeDownloadUrls: boolean;
  public readonly secretPrefix: string;
  public readonly secretEncrypted: Encrypted;
  public readonly previousSecretEncrypted: Encrypted | null;
  public readonly previousSecretExpiresAt: Date | null;
  public readonly customHeadersEncrypted: Encrypted | null;
  public readonly customHeaderNames: string[];
  public readonly consecutiveFailures: number;
  public readonly autoPausedAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;
  public readonly createdByAdminId: string | null;

  constructor(row: WebhookSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.name = row.name;
    this.url = row.url;
    this.enabled = row.enabled;
    this.campIds = row.campIds;
    this.events = row.events as WebhookOperationalEventType[];
    this.payloadLevel = row.payloadLevel;
    this.includeDownloadUrls = row.includeDownloadUrls;
    this.secretPrefix = row.secretPrefix;
    this.secretEncrypted = row.secretEncrypted;
    this.previousSecretEncrypted = row.previousSecretEncrypted;
    this.previousSecretExpiresAt = row.previousSecretExpiresAt;
    this.customHeadersEncrypted = row.customHeadersEncrypted;
    this.customHeaderNames = row.customHeaderNames;
    this.consecutiveFailures = row.consecutiveFailures;
    this.autoPausedAt = row.autoPausedAt;
    this.createdAt = row.createdAt;
    this.updatedAt = row.updatedAt;
    this.createdByAdminId = row.createdByAdminId;
  }

  toDto(now: Date, lastDelivery: WebhookLastDelivery | null = null): Webhook {
    const activePreviousExpiry =
      this.previousSecretExpiresAt !== null && this.previousSecretExpiresAt > now
        ? this.previousSecretExpiresAt.toISOString()
        : null;

    return {
      id: this.id,
      name: this.name,
      url: this.url,
      enabled: this.enabled,
      campIds: this.campIds,
      events: this.events,
      payloadLevel: this.payloadLevel,
      includeDownloadUrls: this.includeDownloadUrls,
      customHeaderNames: this.customHeaderNames,
      secretPrefix: this.secretPrefix,
      previousSecretExpiresAt: activePreviousExpiry,
      consecutiveFailures: this.consecutiveFailures,
      autoPausedAt: this.autoPausedAt?.toISOString() ?? null,
      lastDelivery,
      createdAt: this.createdAt.toISOString(),
      updatedAt: this.updatedAt.toISOString(),
    };
  }

  toAuditRow(): WebhookAuditRow {
    return {
      name: this.name,
      url: this.url,
      enabled: this.enabled,
      campIds: this.campIds,
      events: this.events,
      payloadLevel: this.payloadLevel,
      includeDownloadUrls: this.includeDownloadUrls,
      customHeaderNames: this.customHeaderNames,
      secretPrefix: this.secretPrefix,
      previousSecretExpiresAt: this.previousSecretExpiresAt,
      autoPausedAt: this.autoPausedAt,
    };
  }
}
