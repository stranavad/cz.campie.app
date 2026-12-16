import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull, lte, ne, or, type InferInsertModel, type InferSelectModel } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { generatedPdfJobs } from '../../../db/schema.ts';

export type GeneratedPdfJobRow = InferSelectModel<typeof generatedPdfJobs>;
export type CreateGeneratedPdfJobInput = Pick<
  InferInsertModel<typeof generatedPdfJobs>,
  | 'kind'
  | 'campId'
  | 'turnusId'
  | 'participantId'
  | 'params'
  | 'requestedByActorKind'
  | 'requestedByActorId'
  | 'createdAt'
  | 'expiresAt'
>;

@Injectable()
export class GeneratedPdfJobRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Record a new pending PDF job in the current Organisation.
   * @param input job scope, actor and expiry
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateGeneratedPdfJobInput): Promise<GeneratedPdfJobRow> {
    const [row] = await this.unitOfWork.db
      .insert(generatedPdfJobs)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The PDF job was not recorded');
    }

    return row;
  }

  /**
   * Get a PDF job of the current Organisation by id.
   * @param id job id
   */
  public async getById(id: string): Promise<GeneratedPdfJobRow | null> {
    const [row] = await this.unitOfWork.db.select().from(generatedPdfJobs).where(eq(generatedPdfJobs.id, id));

    return row ?? null;
  }

  /**
   * Get a PDF job of the current Organisation and lock it until the unit of work ends.
   * @param id job id
   */
  public async getByIdForUpdate(id: string): Promise<GeneratedPdfJobRow | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(generatedPdfJobs)
      .where(eq(generatedPdfJobs.id, id))
      .for('update');

    return row ?? null;
  }

  /**
   * Mark a PDF job ready with its stored file and completion timestamp.
   * @param id job id
   * @param fileId stored encrypted PDF file id
   * @param completedAt completion instant
   */
  public async complete(id: string, fileId: string, completedAt: Date): Promise<void> {
    await this.unitOfWork.db
      .update(generatedPdfJobs)
      .set({ status: 'ready', fileId, completedAt })
      .where(eq(generatedPdfJobs.id, id));
  }

  /**
   * Mark a PDF job failed with its completion timestamp.
   * @param id job id
   * @param completedAt completion instant
   */
  public async fail(id: string, completedAt: Date): Promise<void> {
    await this.unitOfWork.db
      .update(generatedPdfJobs)
      .set({ status: 'failed', fileId: null, completedAt })
      .where(eq(generatedPdfJobs.id, id));
  }

  /**
   * Lock all PDF jobs in the current Organisation whose expiry has passed and that are still active or still
   * point to a stored file.
   * @param now current instant
   */
  public async lockExpiredAt(now: Date): Promise<GeneratedPdfJobRow[]> {
    return this.unitOfWork.db
      .select()
      .from(generatedPdfJobs)
      .where(
        and(
          lte(generatedPdfJobs.expiresAt, now),
          or(ne(generatedPdfJobs.status, 'expired'), isNotNull(generatedPdfJobs.fileId)),
        ),
      )
      .for('update');
  }

  /**
   * Mark PDF jobs expired and clear their file references.
   * @param ids job ids
   */
  public async expire(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }

    await this.unitOfWork.db
      .update(generatedPdfJobs)
      .set({ status: 'expired', fileId: null })
      .where(inArray(generatedPdfJobs.id, [...ids]));
  }
}
