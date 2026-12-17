import { Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gt, gte, inArray, isNotNull, lt, lte, ne, sql } from 'drizzle-orm';

import { WEBHOOK_TEST_EVENT_TYPE, type WebhookDeliveryStatus, type WebhookEventType } from '@repo/schema/webhooks';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { webhookDeliveries } from '../../../db/schema.ts';
import { WebhookDeliveryEntity, type WebhookDeliveryInsertModel } from './webhook-delivery.entity.ts';

export type CreateWebhookDelivery = Omit<WebhookDeliveryInsertModel, 'id' | 'organisationId'>;

export type UpdateWebhookDeliveryOutcome = Pick<
  WebhookDeliveryInsertModel,
  'status' | 'attempts' | 'httpStatus' | 'latencyMs' | 'errorCode' | 'responseSnippet' | 'nextRetryAt' | 'completedAt'
>;

export interface ListWebhookDeliveriesFilter {
  readonly status?: WebhookDeliveryStatus;
  readonly eventType?: WebhookEventType;
  readonly cursor?: string;
  readonly since: Date;
  readonly limit: number;
}

@Injectable()
export class WebhookDeliveryRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Get a Webhook delivery of the current Organisation by id.
   * @param id delivery id
   */
  public async getById(id: string): Promise<WebhookDeliveryEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, id));

    return row === undefined ? null : new WebhookDeliveryEntity(row);
  }

  /**
   * Get a Webhook delivery of the current Organisation by id, or throw if missing.
   * @param id delivery id
   * @throws {NotFoundException} when no delivery has this id in the current Organisation
   */
  public async getByIdOrThrow(id: string): Promise<WebhookDeliveryEntity> {
    const entity = await this.getById(id);

    if (entity === null) {
      throw new NotFoundException();
    }

    return entity;
  }

  /**
   * Insert a metadata-only Webhook delivery record in the current Organisation.
   * @param input delivery metadata
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateWebhookDelivery): Promise<WebhookDeliveryEntity> {
    const [row] = await this.unitOfWork.db
      .insert(webhookDeliveries)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Webhook delivery was not created');
    }

    return new WebhookDeliveryEntity(row);
  }

  /**
   * List a page of deliveries for one Webhook, newest first, within the retention window.
   * @param webhookId Webhook id
   * @param filter optional status, eventType, cursor, since cutoff and page limit
   */
  public async listPage(webhookId: string, filter: ListWebhookDeliveriesFilter): Promise<WebhookDeliveryEntity[]> {
    const conditions = [
      eq(webhookDeliveries.webhookId, webhookId),
      gte(webhookDeliveries.createdAt, filter.since),
      ...(filter.status === undefined ? [] : [eq(webhookDeliveries.status, filter.status)]),
      ...(filter.eventType === undefined ? [] : [eq(webhookDeliveries.eventType, filter.eventType)]),
      ...(filter.cursor === undefined
        ? []
        : [
            sql`(${webhookDeliveries.createdAt}, ${webhookDeliveries.id}) < (
              SELECT ${webhookDeliveries.createdAt}, ${webhookDeliveries.id}
              FROM ${webhookDeliveries}
              WHERE ${webhookDeliveries.id} = ${filter.cursor}
            )`,
          ]),
    ];

    const rows = await this.unitOfWork.db
      .select()
      .from(webhookDeliveries)
      .where(and(...conditions))
      .orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
      .limit(filter.limit);

    return rows.map((row) => new WebhookDeliveryEntity(row));
  }

  /**
   * Load the most recent delivery entity for each listed Webhook within the retention window.
   * @param webhookIds Webhook ids to inspect
   * @param since retention cutoff instant
   */
  public async listLatestByWebhookIds(
    webhookIds: readonly string[],
    since: Date,
  ): Promise<Map<string, WebhookDeliveryEntity>> {
    if (webhookIds.length === 0) {
      return new Map();
    }

    const rows = await this.unitOfWork.db
      .selectDistinctOn([webhookDeliveries.webhookId])
      .from(webhookDeliveries)
      .where(and(inArray(webhookDeliveries.webhookId, [...webhookIds]), gte(webhookDeliveries.createdAt, since)))
      .orderBy(webhookDeliveries.webhookId, desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id));

    return new Map(rows.map((row) => [row.webhookId, new WebhookDeliveryEntity(row)]));
  }

  /**
   * Get a delivery belonging to a specific Webhook in the current Organisation.
   * @param webhookId parent Webhook id
   * @param id delivery id
   * @throws {NotFoundException} when no delivery matches both ids in the current Organisation
   */
  public async getByWebhookAndIdOrThrow(webhookId: string, id: string): Promise<WebhookDeliveryEntity> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.webhookId, webhookId), eq(webhookDeliveries.id, id)));

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new WebhookDeliveryEntity(row);
  }

  /**
   * Update a delivery row with the outcome of an attempt.
   * @param id delivery id
   * @param input updated attempt count, status, HTTP status, latency, error code and snippet
   * @throws {NotFoundException} when no delivery has this id in the current Organisation
   */
  public async updateOutcome(id: string, input: UpdateWebhookDeliveryOutcome): Promise<WebhookDeliveryEntity> {
    const [row] = await this.unitOfWork.db
      .update(webhookDeliveries)
      .set(input)
      .where(eq(webhookDeliveries.id, id))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new WebhookDeliveryEntity(row);
  }

  /**
   * Tell whether the Webhook's current unbroken failure streak (excluding interactive `webhook.test` pings)
   * began at or before `cutoff` with zero successful operational deliveries since.
   * Bounded to `previousFailureCount` recent failures so failures prior to a success or re-enable never count.
   * @param webhookId Webhook id
   * @param previousFailureCount consecutive failures recorded before the current failure
   * @param cutoff window cutoff instant (e.g. now - 72h)
   */
  public async hasFailureStreakSince(webhookId: string, previousFailureCount: number, cutoff: Date): Promise<boolean> {
    if (previousFailureCount <= 0) {
      return false;
    }

    const recentFailures = await this.unitOfWork.db
      .select({ completedAt: webhookDeliveries.completedAt })
      .from(webhookDeliveries)
      .where(
        and(
          eq(webhookDeliveries.webhookId, webhookId),
          eq(webhookDeliveries.status, 'failed'),
          ne(webhookDeliveries.eventType, WEBHOOK_TEST_EVENT_TYPE),
          isNotNull(webhookDeliveries.completedAt),
        ),
      )
      .orderBy(desc(webhookDeliveries.completedAt), desc(webhookDeliveries.id))
      .limit(previousFailureCount + 1);

    const oldestInStreak = recentFailures.at(-1)?.completedAt ?? null;

    if (oldestInStreak === null || oldestInStreak > cutoff) {
      return false;
    }

    const [successSince] = await this.unitOfWork.db
      .select({ id: webhookDeliveries.id })
      .from(webhookDeliveries)
      .where(
        and(
          eq(webhookDeliveries.webhookId, webhookId),
          eq(webhookDeliveries.status, 'delivered'),
          ne(webhookDeliveries.eventType, WEBHOOK_TEST_EVENT_TYPE),
          gt(webhookDeliveries.completedAt, oldestInStreak),
          lte(webhookDeliveries.completedAt, new Date(cutoff.getTime() + 72 * 60 * 60 * 1000)),
        ),
      )
      .limit(1);

    return successSince === undefined;
  }

  /**
   * Delete expired Delivery log rows older than the retention cutoff in the current Organisation.
   * @param before cutoff timestamp (rows with created_at < before are removed)
   */
  public async removeOlderThan(before: Date): Promise<number> {
    const rows = await this.unitOfWork.db
      .delete(webhookDeliveries)
      .where(lt(webhookDeliveries.createdAt, before))
      .returning({ id: webhookDeliveries.id });

    return rows.length;
  }

  /**
   * Cancel all pending or retrying deliveries for a Webhook.
   * @param webhookId Webhook id
   * @param completedAt cancellation timestamp
   */
  public async cancelPendingByWebhook(webhookId: string, completedAt: Date): Promise<number> {
    const rows = await this.unitOfWork.db
      .update(webhookDeliveries)
      .set({ status: 'cancelled', nextRetryAt: null, completedAt })
      .where(
        and(eq(webhookDeliveries.webhookId, webhookId), inArray(webhookDeliveries.status, ['pending', 'retrying'])),
      )
      .returning({ id: webhookDeliveries.id });

    return rows.length;
  }

  /**
   * Cancel all pending or retrying deliveries associated with a Registration (including deliveries targeting
   * any of its Participants, Payments, Invoice requests, Consents, Documents, Health records, or Camp letters).
   * @param registrationId Registration id
   * @param completedAt cancellation timestamp
   */
  public async cancelPendingByRegistration(registrationId: string, completedAt: Date): Promise<number> {
    const rows = await this.unitOfWork.db
      .update(webhookDeliveries)
      .set({ status: 'cancelled', nextRetryAt: null, completedAt })
      .where(
        and(
          eq(webhookDeliveries.registrationId, registrationId),
          inArray(webhookDeliveries.status, ['pending', 'retrying']),
        ),
      )
      .returning({ id: webhookDeliveries.id });

    return rows.length;
  }
}
