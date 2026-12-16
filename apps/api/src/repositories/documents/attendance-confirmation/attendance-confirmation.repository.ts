import { Injectable, NotFoundException } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { attendanceConfirmations } from '../../../db/schema.ts';
import { AttendanceConfirmationEntity } from './attendance-confirmation.entity.ts';

export interface UpsertAttendanceConfirmationInput {
  readonly participantId: string;
  readonly fromDate: string;
  readonly toDate: string;
  readonly amountCzk: number | null;
  readonly note: string | null;
  readonly issuedByAdminId: string | null;
  readonly now: Date;
}

@Injectable()
export class AttendanceConfirmationRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Get a Participant's attendance confirmation in the current Organisation, or null if not issued.
   * @param participantId Participant id
   */
  public async getByParticipant(participantId: string): Promise<AttendanceConfirmationEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(attendanceConfirmations)
      .where(eq(attendanceConfirmations.participantId, participantId));

    return row === undefined ? null : new AttendanceConfirmationEntity(row);
  }

  /**
   * List attendance confirmations for a set of Participants in the current Organisation, indexed by Participant id.
   * @param participantIds Participant ids
   */
  public async listByParticipants(
    participantIds: readonly string[],
  ): Promise<ReadonlyMap<string, AttendanceConfirmationEntity>> {
    if (participantIds.length === 0) {
      return new Map();
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(attendanceConfirmations)
      .where(inArray(attendanceConfirmations.participantId, [...participantIds]));

    return new Map(rows.map((row) => [row.participantId, new AttendanceConfirmationEntity(row)]));
  }

  /**
   * Create or update a Participant's attendance confirmation, keeping the original `issuedAt` when updating.
   * @param input confirmation fields, admin id and current time
   * @throws {Error} when the database returns no row
   */
  public async upsert(input: UpsertAttendanceConfirmationInput): Promise<AttendanceConfirmationEntity> {
    const [row] = await this.unitOfWork.db
      .insert(attendanceConfirmations)
      .values({
        organisationId: this.unitOfWork.organisationId,
        participantId: input.participantId,
        fromDate: input.fromDate,
        toDate: input.toDate,
        amountCzk: input.amountCzk,
        note: input.note,
        issuedAt: input.now,
        issuedByAdminId: input.issuedByAdminId,
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: attendanceConfirmations.participantId,
        set: {
          fromDate: input.fromDate,
          toDate: input.toDate,
          amountCzk: input.amountCzk,
          note: input.note,
          issuedByAdminId: input.issuedByAdminId,
          updatedAt: input.now,
        },
      })
      .returning();

    if (row === undefined) {
      throw new Error('The attendance confirmation was not saved');
    }

    return new AttendanceConfirmationEntity(row);
  }

  /**
   * Delete a Participant's attendance confirmation in the current Organisation.
   * @param participantId Participant id
   * @throws {NotFoundException} when the Participant has no issued attendance confirmation
   */
  public async removeByParticipant(participantId: string): Promise<AttendanceConfirmationEntity> {
    const [row] = await this.unitOfWork.db
      .delete(attendanceConfirmations)
      .where(eq(attendanceConfirmations.participantId, participantId))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new AttendanceConfirmationEntity(row);
  }
}
