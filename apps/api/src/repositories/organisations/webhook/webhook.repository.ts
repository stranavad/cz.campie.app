import { Injectable, NotFoundException } from '@nestjs/common';
import { and, arrayContains, count, desc, eq, isNull, or, sql } from 'drizzle-orm';

import type { WebhookOperationalEventType } from '@repo/schema/webhooks';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { webhooks } from '../../../db/schema.ts';
import { WebhookEntity, type WebhookInsertModel } from './webhook.entity.ts';

export type CreateWebhook = Omit<
  WebhookInsertModel,
  | 'id'
  | 'organisationId'
  | 'previousSecretEncrypted'
  | 'previousSecretExpiresAt'
  | 'consecutiveFailures'
  | 'autoPausedAt'
>;

export type UpdateWebhook = Partial<
  Pick<
    WebhookInsertModel,
    | 'name'
    | 'url'
    | 'enabled'
    | 'campIds'
    | 'events'
    | 'payloadLevel'
    | 'includeDownloadUrls'
    | 'secretPrefix'
    | 'secretEncrypted'
    | 'previousSecretEncrypted'
    | 'previousSecretExpiresAt'
    | 'customHeadersEncrypted'
    | 'customHeaderNames'
    | 'consecutiveFailures'
    | 'autoPausedAt'
    | 'updatedAt'
  >
>;

@Injectable()
export class WebhookRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List all Webhooks of the current Organisation, newest first.
   */
  public async list(): Promise<WebhookEntity[]> {
    const rows = await this.unitOfWork.db.select().from(webhooks).orderBy(desc(webhooks.createdAt), desc(webhooks.id));

    return rows.map((row) => new WebhookEntity(row));
  }

  /**
   * List all enabled Webhooks of the current Organisation subscribed to an operational event type and
   * matching the optional Camp scope (`camp_ids IS NULL` or `campId = ANY(camp_ids)`).
   * @param eventType operational Webhook event type
   * @param campId Camp id, or null for Organisation-wide events
   */
  public async listEnabledForEvent(
    eventType: WebhookOperationalEventType,
    campId: string | null,
  ): Promise<WebhookEntity[]> {
    const campScope =
      campId === null
        ? isNull(webhooks.campIds)
        : or(isNull(webhooks.campIds), sql`${campId}::uuid = ANY(${webhooks.campIds})`);

    const rows = await this.unitOfWork.db
      .select()
      .from(webhooks)
      .where(and(eq(webhooks.enabled, true), arrayContains(webhooks.events, [eventType]), campScope))
      .orderBy(desc(webhooks.createdAt), desc(webhooks.id));

    return rows.map((row) => new WebhookEntity(row));
  }

  /**
   * Count Webhooks belonging to the current Organisation.
   */
  public async countAll(): Promise<number> {
    const [row] = await this.unitOfWork.db.select({ total: count() }).from(webhooks);

    return Number(row?.total ?? 0);
  }

  /**
   * Get a Webhook of the current Organisation by id.
   * @param id Webhook id
   */
  public async getById(id: string): Promise<WebhookEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(webhooks).where(eq(webhooks.id, id));

    return row === undefined ? null : new WebhookEntity(row);
  }

  /**
   * Lock and load a Webhook row (`FOR UPDATE`) so concurrent delivery workers serialize failure counters
   * and auto-pause transitions safely.
   * @param id Webhook id
   */
  public async getByIdForUpdate(id: string): Promise<WebhookEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(webhooks).where(eq(webhooks.id, id)).for('update');

    return row === undefined ? null : new WebhookEntity(row);
  }

  /**
   * Get a Webhook of the current Organisation by id, or throw if missing.
   * @param id Webhook id
   * @throws {NotFoundException} when no Webhook has this id in the current Organisation
   */
  public async getByIdOrThrow(id: string): Promise<WebhookEntity> {
    const entity = await this.getById(id);

    if (entity === null) {
      throw new NotFoundException();
    }

    return entity;
  }

  /**
   * Create a new Webhook in the current Organisation.
   * @param input Webhook fields including encrypted secret and optional encrypted custom headers
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateWebhook): Promise<WebhookEntity> {
    const [row] = await this.unitOfWork.db
      .insert(webhooks)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Webhook was not created');
    }

    return new WebhookEntity(row);
  }

  /**
   * Update a Webhook of the current Organisation.
   * @param id Webhook id
   * @param input columns to update
   * @throws {NotFoundException} when no Webhook has this id in the current Organisation
   */
  public async update(id: string, input: UpdateWebhook): Promise<WebhookEntity> {
    const [row] = await this.unitOfWork.db.update(webhooks).set(input).where(eq(webhooks.id, id)).returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new WebhookEntity(row);
  }

  /**
   * Permanently remove a Webhook of the current Organisation.
   * @param id Webhook id
   * @throws {NotFoundException} when no Webhook has this id in the current Organisation
   */
  public async remove(id: string): Promise<void> {
    const rows = await this.unitOfWork.db.delete(webhooks).where(eq(webhooks.id, id)).returning({ id: webhooks.id });

    if (rows.length === 0) {
      throw new NotFoundException();
    }
  }
}
