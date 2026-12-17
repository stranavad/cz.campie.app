import { Injectable } from '@nestjs/common';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';

import type { HealthRecordRowStatus, HealthRecordSource } from '@repo/schema/health';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import type { Encrypted } from '../../../core/encryption/cipher.ts';
import { healthRecordAttachments, healthRecords } from '../../../db/schema.ts';
import { HealthRecordAttachmentEntity, HealthRecordEntity } from './health-record.entity.ts';

export interface CreateHealthRecord {
  readonly participantId: string;
  readonly formVersionId: string;
  readonly status: HealthRecordRowStatus;
  readonly source: HealthRecordSource;
  readonly encryptedPayload: Encrypted;
  readonly completedAt: Date | null;
  readonly updatedAt: Date;
}

export interface UpdateHealthRecord {
  readonly formVersionId: string;
  readonly status: HealthRecordRowStatus;
  readonly source?: HealthRecordSource;
  readonly encryptedPayload: Encrypted;
  readonly encryptedReopenNote?: Encrypted | null;
  readonly completedAt: Date | null;
  readonly updatedAt: Date;
}

export interface CreateHealthRecordAttachment {
  readonly healthRecordId: string;
  readonly fileId: string;
  readonly encryptedLabel: Encrypted | null;
  readonly uploadedAt: Date;
  readonly uploadedByActor: string;
}

@Injectable()
export class HealthRecordRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Get a Health record of the current Organisation by id, or null when missing.
   * @param id Health record id
   */
  public async getById(id: string): Promise<HealthRecordEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(healthRecords).where(eq(healthRecords.id, id));

    return row === undefined ? null : new HealthRecordEntity(row);
  }

  /**
   * Get a Participant's Health record, or null when none has been created yet.
   * @param participantId Participant id
   */
  public async getByParticipant(participantId: string): Promise<HealthRecordEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(healthRecords)
      .where(eq(healthRecords.participantId, participantId));

    return row === undefined ? null : new HealthRecordEntity(row);
  }

  /**
   * List Health records for several Participants in one query.
   * @param participantIds Participant ids
   */
  public async listByParticipants(participantIds: readonly string[]): Promise<HealthRecordEntity[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(healthRecords)
      .where(inArray(healthRecords.participantId, [...participantIds]));

    return rows.map((row) => new HealthRecordEntity(row));
  }

  /**
   * Batch-read Health record statuses for Participants without touching encrypted payloads.
   * @param participantIds Participant ids
   * @returns a map from Participant id to row status; Participants without a row are omitted
   */
  public async listStatusesOf(participantIds: readonly string[]): Promise<Map<string, HealthRecordRowStatus>> {
    if (participantIds.length === 0) {
      return new Map();
    }

    const rows = await this.unitOfWork.db
      .select({ participantId: healthRecords.participantId, status: healthRecords.status })
      .from(healthRecords)
      .where(inArray(healthRecords.participantId, [...participantIds]));

    return new Map(rows.map(({ participantId, status }) => [participantId, status]));
  }

  /**
   * Batch-read Health record status and source for Participants without touching encrypted payloads.
   * @param participantIds Participant ids
   * @returns a map from Participant id to status and source; Participants without a row are omitted
   */
  public async listSummariesOf(
    participantIds: readonly string[],
  ): Promise<Map<string, { readonly status: HealthRecordRowStatus; readonly source: HealthRecordSource }>> {
    if (participantIds.length === 0) {
      return new Map();
    }

    const rows = await this.unitOfWork.db
      .select({
        participantId: healthRecords.participantId,
        status: healthRecords.status,
        source: healthRecords.source,
      })
      .from(healthRecords)
      .where(inArray(healthRecords.participantId, [...participantIds]));

    return new Map(rows.map(({ participantId, status, source }) => [participantId, { status, source }]));
  }

  /**
   * Create a Participant's Health record at version 1.
   * @param input the Health record fields
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateHealthRecord): Promise<HealthRecordEntity> {
    const [row] = await this.unitOfWork.db
      .insert(healthRecords)
      .values({
        ...input,
        organisationId: this.unitOfWork.organisationId,
        version: 1,
      })
      .returning();

    if (row === undefined) {
      throw new Error('The Health record was not created');
    }

    return new HealthRecordEntity(row);
  }

  /**
   * Update a Health record and increment its optimistic concurrency version only when the stored version
   * matches `expectedVersion`.
   * @param id Health record id
   * @param expectedVersion the version the caller read
   * @param fields the updated columns
   * @returns the updated entity, or null when the version no longer matches
   */
  public async updateIfVersion(
    id: string,
    expectedVersion: number,
    fields: UpdateHealthRecord,
  ): Promise<HealthRecordEntity | null> {
    const [row] = await this.unitOfWork.db
      .update(healthRecords)
      .set({
        ...fields,
        version: sql`${healthRecords.version} + 1`,
      })
      .where(and(eq(healthRecords.id, id), eq(healthRecords.version, expectedVersion)))
      .returning();

    return row === undefined ? null : new HealthRecordEntity(row);
  }

  /**
   * List attachments of one Health record, oldest first.
   * @param healthRecordId Health record id
   */
  public async listAttachments(healthRecordId: string): Promise<HealthRecordAttachmentEntity[]> {
    const rows = await this.unitOfWork.db
      .select()
      .from(healthRecordAttachments)
      .where(eq(healthRecordAttachments.healthRecordId, healthRecordId))
      .orderBy(asc(healthRecordAttachments.uploadedAt), asc(healthRecordAttachments.id));

    return rows.map((row) => new HealthRecordAttachmentEntity(row));
  }

  /**
   * List attachments of several Health records in one query, oldest first.
   * @param healthRecordIds Health record ids
   */
  public async listAttachmentsOf(healthRecordIds: readonly string[]): Promise<HealthRecordAttachmentEntity[]> {
    if (healthRecordIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(healthRecordAttachments)
      .where(inArray(healthRecordAttachments.healthRecordId, [...healthRecordIds]))
      .orderBy(asc(healthRecordAttachments.uploadedAt), asc(healthRecordAttachments.id));

    return rows.map((row) => new HealthRecordAttachmentEntity(row));
  }

  /**
   * Count attachments on a Health record.
   * @param healthRecordId Health record id
   */
  public async countAttachments(healthRecordId: string): Promise<number> {
    const [row] = await this.unitOfWork.db
      .select({ total: count() })
      .from(healthRecordAttachments)
      .where(eq(healthRecordAttachments.healthRecordId, healthRecordId));

    return row?.total ?? 0;
  }

  /**
   * Get one attachment belonging to a Health record, or null if missing.
   * @param healthRecordId Health record id
   * @param attachmentId attachment id
   */
  public async getAttachmentById(
    healthRecordId: string,
    attachmentId: string,
  ): Promise<HealthRecordAttachmentEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(healthRecordAttachments)
      .where(
        and(eq(healthRecordAttachments.healthRecordId, healthRecordId), eq(healthRecordAttachments.id, attachmentId)),
      );

    return row === undefined ? null : new HealthRecordAttachmentEntity(row);
  }

  /**
   * Create a medical attachment row on a Health record.
   * @param input the attachment fields
   * @throws {Error} when the database returns no row
   */
  public async createAttachment(input: CreateHealthRecordAttachment): Promise<HealthRecordAttachmentEntity> {
    const [row] = await this.unitOfWork.db
      .insert(healthRecordAttachments)
      .values({
        ...input,
        organisationId: this.unitOfWork.organisationId,
      })
      .returning();

    if (row === undefined) {
      throw new Error('The Health record attachment was not created');
    }

    return new HealthRecordAttachmentEntity(row);
  }

  /**
   * Delete one attachment row of a Health record, returning the removed row so the caller can delete its file.
   * @param healthRecordId Health record id
   * @param attachmentId attachment id
   */
  public async removeAttachment(
    healthRecordId: string,
    attachmentId: string,
  ): Promise<HealthRecordAttachmentEntity | null> {
    const [row] = await this.unitOfWork.db
      .delete(healthRecordAttachments)
      .where(
        and(eq(healthRecordAttachments.healthRecordId, healthRecordId), eq(healthRecordAttachments.id, attachmentId)),
      )
      .returning();

    return row === undefined ? null : new HealthRecordAttachmentEntity(row);
  }
}
