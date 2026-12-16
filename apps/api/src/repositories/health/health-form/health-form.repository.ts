import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNull } from 'drizzle-orm';

import type { HealthFormDefinition, HealthFormPublishImpact } from '@repo/schema/health';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import {
  healthRecordForms,
  healthRecordFormVersions,
  healthRecords,
  participants,
  registrations,
  turnusy,
} from '../../../db/schema.ts';
import { HealthFormDraftEntity, HealthFormVersionEntity } from './health-form.entity.ts';

export interface HealthDraftFields {
  readonly draft: HealthFormDefinition;
  readonly completeByDaysBeforeStart: number | null;
}

@Injectable()
export class HealthFormRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Get a Camp's saved Health record draft.
   * @param campId Camp id
   */
  public async getDraft(campId: string): Promise<HealthFormDraftEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(healthRecordForms).where(eq(healthRecordForms.campId, campId));

    return row === undefined ? null : new HealthFormDraftEntity(row);
  }

  /**
   * Get a Camp's Health record draft locked until the unit of work ends, seeding the preset row first when
   * none exists, so publishes of one Camp run one after another.
   * @param campId Camp id
   * @param preset default draft and lead days
   * @throws {NotFoundException} when the locked draft row cannot be read back
   */
  public async lockDraft(campId: string, preset: HealthDraftFields): Promise<HealthFormDraftEntity> {
    await this.unitOfWork.db
      .insert(healthRecordForms)
      .values({ organisationId: this.unitOfWork.organisationId, campId, ...preset })
      .onConflictDoNothing();

    const [row] = await this.unitOfWork.db
      .select()
      .from(healthRecordForms)
      .where(eq(healthRecordForms.campId, campId))
      .for('update');

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new HealthFormDraftEntity(row);
  }

  /**
   * Save a Camp's Health record draft and recommended complete-by lead days, replacing any previous draft.
   * @param campId Camp id
   * @param fields the draft definition and lead days
   * @throws {Error} when the database returns no row
   */
  public async saveDraft(campId: string, fields: HealthDraftFields): Promise<HealthFormDraftEntity> {
    const [row] = await this.unitOfWork.db
      .insert(healthRecordForms)
      .values({ organisationId: this.unitOfWork.organisationId, campId, ...fields })
      .onConflictDoUpdate({ target: [healthRecordForms.organisationId, healthRecordForms.campId], set: fields })
      .returning();

    if (row === undefined) {
      throw new Error('The Health record draft was not saved');
    }

    return new HealthFormDraftEntity(row);
  }

  /**
   * Get a Camp's latest published Health record version.
   * @param campId Camp id
   */
  public async getLatestVersion(campId: string): Promise<HealthFormVersionEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(healthRecordFormVersions)
      .where(eq(healthRecordFormVersions.campId, campId))
      .orderBy(desc(healthRecordFormVersions.version))
      .limit(1);

    return row === undefined ? null : new HealthFormVersionEntity(row);
  }

  /**
   * Get a published Health record version by id, or throw if missing.
   * @param id version id
   * @throws {NotFoundException} when no Health record version has this id in the current Organisation
   */
  public async getVersionByIdOrThrow(id: string): Promise<HealthFormVersionEntity> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(healthRecordFormVersions)
      .where(eq(healthRecordFormVersions.id, id));

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new HealthFormVersionEntity(row);
  }

  /**
   * List published Health record versions by ids in one query.
   * @param ids version ids
   */
  public async listVersionsByIds(ids: readonly string[]): Promise<HealthFormVersionEntity[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(healthRecordFormVersions)
      .where(inArray(healthRecordFormVersions.id, [...ids]));

    return rows.map((row) => new HealthFormVersionEntity(row));
  }

  /**
   * List the definitions of every published Health record version of a Camp, oldest first.
   * @param campId Camp id
   */
  public async listPublished(campId: string): Promise<{ definition: HealthFormDefinition }[]> {
    return this.unitOfWork.db
      .select({ definition: healthRecordFormVersions.definition })
      .from(healthRecordFormVersions)
      .where(eq(healthRecordFormVersions.campId, campId))
      .orderBy(asc(healthRecordFormVersions.version));
  }

  /**
   * Publish an immutable version of a Camp's Health record configuration.
   * @param campId Camp id
   * @param input version number, definition, publish instant and publishing admin id
   * @throws {Error} when the database returns no row
   */
  public async createVersion(
    campId: string,
    input: {
      version: number;
      definition: HealthFormDefinition;
      publishedAt: Date;
      publishedBy: string | null;
    },
  ): Promise<HealthFormVersionEntity> {
    const [row] = await this.unitOfWork.db
      .insert(healthRecordFormVersions)
      .values({
        ...input,
        campId,
        organisationId: this.unitOfWork.organisationId,
      })
      .returning();

    if (row === undefined) {
      throw new Error('The Health record version was not published');
    }

    return new HealthFormVersionEntity(row);
  }

  /**
   * Count Registered Participants of a Camp (on non-Erased Registrations) who already have an In progress or
   * Filled Health record, so publishing a new version warns the admin before confirming.
   * @param campId Camp id
   */
  public async getPublishImpact(campId: string): Promise<HealthFormPublishImpact> {
    const rows = await this.unitOfWork.db
      .select({ status: healthRecords.status, total: count() })
      .from(healthRecords)
      .innerJoin(participants, eq(participants.id, healthRecords.participantId))
      .innerJoin(registrations, eq(registrations.id, participants.registrationId))
      .innerJoin(turnusy, eq(turnusy.id, registrations.turnusId))
      .where(and(eq(turnusy.campId, campId), eq(participants.status, 'registered'), isNull(registrations.erasedAt)))
      .groupBy(healthRecords.status);

    return {
      inProgressCount: rows.find(({ status }) => status === 'in_progress')?.total ?? 0,
      filledCount: rows.find(({ status }) => status === 'filled')?.total ?? 0,
    };
  }
}
