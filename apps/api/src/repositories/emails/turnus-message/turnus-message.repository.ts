import { Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { turnusMessages } from '../../../db/schema.ts';
import { TurnusMessageEntity, type TurnusMessageInsertModel } from './turnus-message.entity.ts';

export type CreateTurnusMessage = Omit<TurnusMessageInsertModel, 'id' | 'organisationId'>;

@Injectable()
export class TurnusMessageRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List sent free-form messages of a Turnus in the current Organisation, newest first.
   * @param turnusId Turnus id
   */
  public async listByTurnus(turnusId: string): Promise<TurnusMessageEntity[]> {
    const rows = await this.unitOfWork.db
      .select()
      .from(turnusMessages)
      .where(eq(turnusMessages.turnusId, turnusId))
      .orderBy(desc(turnusMessages.sentAt), desc(turnusMessages.id));

    return rows.map((row) => new TurnusMessageEntity(row));
  }

  /**
   * Get a sent free-form message of the current Organisation by id.
   * @param id Turnus message id
   */
  public async getById(id: string): Promise<TurnusMessageEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(turnusMessages).where(eq(turnusMessages.id, id));

    return row === undefined ? null : new TurnusMessageEntity(row);
  }

  /**
   * Persist a sent free-form Turnus message in the current Organisation.
   * @param input the message fields
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateTurnusMessage): Promise<TurnusMessageEntity> {
    const [row] = await this.unitOfWork.db
      .insert(turnusMessages)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Turnus message was not created');
    }

    return new TurnusMessageEntity(row);
  }
}
