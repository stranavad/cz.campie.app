import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, eq, inArray } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { campLetters } from '../../../db/schema.ts';
import { CampLetterEntity, type CampLetterInsertModel } from './camp-letter.entity.ts';

export type CreateCampLetter = Omit<CampLetterInsertModel, 'id' | 'organisationId'>;
export type UpdateCampLetter = Partial<
  Pick<CampLetterInsertModel, 'targetDeliveryDate' | 'writerEmail' | 'encryptedPayload' | 'photoFileId' | 'updatedAt'>
>;

@Injectable()
export class CampLetterRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Get a Camp letter of the current Organisation by id.
   * @param id Camp letter id
   */
  public async getById(id: string): Promise<CampLetterEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(campLetters).where(eq(campLetters.id, id));

    return row === undefined ? null : new CampLetterEntity(row);
  }

  /**
   * Get a Camp letter of the current Organisation by id, locked until the unit of work ends.
   * @param id Camp letter id
   */
  public async getByIdForUpdate(id: string): Promise<CampLetterEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(campLetters).where(eq(campLetters.id, id)).for('update');

    return row === undefined ? null : new CampLetterEntity(row);
  }

  /**
   * List every Camp letter of the given Participants, ordered by delivery date then creation time.
   * @param participantIds Participant ids
   */
  public async listByParticipants(participantIds: readonly string[]): Promise<CampLetterEntity[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(campLetters)
      .where(inArray(campLetters.participantId, [...participantIds]))
      .orderBy(asc(campLetters.targetDeliveryDate), asc(campLetters.createdAt), asc(campLetters.id));

    return rows.map((row) => new CampLetterEntity(row));
  }

  /**
   * Count all Camp letters (pending, printed and declined, across all writers) for one Participant and
   * target delivery date.
   * @param participantId Participant id
   * @param targetDeliveryDate YYYY-MM-DD delivery date
   */
  public async countForParticipantOnDate(participantId: string, targetDeliveryDate: string): Promise<number> {
    const [row] = await this.unitOfWork.db
      .select({ total: count() })
      .from(campLetters)
      .where(and(eq(campLetters.participantId, participantId), eq(campLetters.targetDeliveryDate, targetDeliveryDate)));

    return row?.total ?? 0;
  }

  /**
   * Create a Camp letter in the current Organisation.
   * @param input letter fields
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateCampLetter): Promise<CampLetterEntity> {
    const [row] = await this.unitOfWork.db
      .insert(campLetters)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Camp letter was not created');
    }

    return new CampLetterEntity(row);
  }

  /**
   * Update a Camp letter of the current Organisation.
   * @param id Camp letter id
   * @param input fields to update
   * @throws {NotFoundException} when no Camp letter has this id in the current Organisation
   */
  public async update(id: string, input: UpdateCampLetter): Promise<CampLetterEntity> {
    const [row] = await this.unitOfWork.db.update(campLetters).set(input).where(eq(campLetters.id, id)).returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new CampLetterEntity(row);
  }

  /**
   * Delete a Camp letter of the current Organisation.
   * @param id Camp letter id
   * @throws {NotFoundException} when no Camp letter has this id in the current Organisation
   */
  public async remove(id: string): Promise<void> {
    const deleted = await this.unitOfWork.db.delete(campLetters).where(eq(campLetters.id, id)).returning({
      id: campLetters.id,
    });

    if (deleted.length === 0) {
      throw new NotFoundException();
    }
  }

  /**
   * Delete all pending Camp letters created via a share link and return their deleted ids and photo file ids.
   * @param shareLinkId share link id
   */
  public async removePendingByShareLink(
    shareLinkId: string,
  ): Promise<{ readonly id: string; readonly photoFileId: string | null }[]> {
    const rows = await this.unitOfWork.db
      .delete(campLetters)
      .where(and(eq(campLetters.shareLinkId, shareLinkId), eq(campLetters.status, 'pending')))
      .returning({ id: campLetters.id, photoFileId: campLetters.photoFileId });

    return rows;
  }

  /**
   * Delete all pending Camp letters for the given Participants (e.g. when a Registration moves to another
   * Turnus) and return their deleted ids and photo file ids.
   * @param participantIds Participant ids
   */
  public async removePendingByParticipants(
    participantIds: readonly string[],
  ): Promise<{ readonly id: string; readonly photoFileId: string | null }[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .delete(campLetters)
      .where(and(inArray(campLetters.participantId, [...participantIds]), eq(campLetters.status, 'pending')))
      .returning({ id: campLetters.id, photoFileId: campLetters.photoFileId });

    return rows;
  }
}
