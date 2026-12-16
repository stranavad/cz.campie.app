import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { campLetterShareLinks } from '../../../db/schema.ts';
import { CampLetterShareLinkEntity, type CampLetterShareLinkInsertModel } from './camp-letter-share-link.entity.ts';

export type CreateCampLetterShareLink = Omit<CampLetterShareLinkInsertModel, 'id' | 'organisationId' | 'revokedAt'>;

@Injectable()
export class CampLetterShareLinkRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Get a share link of the current Organisation by id.
   * @param id share link id
   */
  public async getById(id: string): Promise<CampLetterShareLinkEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(campLetterShareLinks).where(eq(campLetterShareLinks.id, id));

    return row === undefined ? null : new CampLetterShareLinkEntity(row);
  }

  /**
   * Get a share link of the current Organisation by id, locked until the unit of work ends.
   * @param id share link id
   */
  public async getByIdForUpdate(id: string): Promise<CampLetterShareLinkEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(campLetterShareLinks)
      .where(eq(campLetterShareLinks.id, id))
      .for('update');

    return row === undefined ? null : new CampLetterShareLinkEntity(row);
  }

  /**
   * Get a share link of the current Organisation by its SHA-256 token hash.
   * @param tokenHash hex SHA-256 hash of the bearer token
   */
  public async getByTokenHash(tokenHash: string): Promise<CampLetterShareLinkEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(campLetterShareLinks)
      .where(eq(campLetterShareLinks.tokenHash, tokenHash));

    return row === undefined ? null : new CampLetterShareLinkEntity(row);
  }

  /**
   * List active (non-revoked) share links for the given Participants, oldest first.
   * @param participantIds Participant ids
   */
  public async listActiveByParticipants(participantIds: readonly string[]): Promise<CampLetterShareLinkEntity[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(campLetterShareLinks)
      .where(
        and(inArray(campLetterShareLinks.participantId, [...participantIds]), isNull(campLetterShareLinks.revokedAt)),
      )
      .orderBy(asc(campLetterShareLinks.createdAt), asc(campLetterShareLinks.id));

    return rows.map((row) => new CampLetterShareLinkEntity(row));
  }

  /**
   * Create a share link in the current Organisation.
   * @param input share link fields
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateCampLetterShareLink): Promise<CampLetterShareLinkEntity> {
    const [row] = await this.unitOfWork.db
      .insert(campLetterShareLinks)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Camp letter share link was not created');
    }

    return new CampLetterShareLinkEntity(row);
  }

  /**
   * Mark a share link revoked at the given instant.
   * @param id share link id
   * @param revokedAt revocation timestamp
   * @throws {NotFoundException} when no share link has this id in the current Organisation
   */
  public async revoke(id: string, revokedAt: Date): Promise<CampLetterShareLinkEntity> {
    const [row] = await this.unitOfWork.db
      .update(campLetterShareLinks)
      .set({ revokedAt })
      .where(eq(campLetterShareLinks.id, id))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new CampLetterShareLinkEntity(row);
  }
}
