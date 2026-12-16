import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, or, type InferSelectModel } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { friendPreferences, oddilAssignments, oddilNotes, oddily } from '../../../db/schema.ts';
import { OddilEntity } from './oddil.entity.ts';

export type OddilNoteRow = InferSelectModel<typeof oddilNotes>;

export interface FriendEdge {
  readonly participantId: string;
  readonly friendParticipantId: string;
}

/**
 * Order two Participant ids canonically so each symmetric Friend preference is stored once.
 * @param a first Participant id
 * @param b second Participant id
 */
export function canonicalFriendPair(a: string, b: string): [string, string] {
  return a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
}

@Injectable()
export class OddilRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List a Turnus's Oddíly in display order.
   * @param turnusId Turnus id
   */
  public async listByTurnus(turnusId: string): Promise<OddilEntity[]> {
    const rows = await this.unitOfWork.db
      .select()
      .from(oddily)
      .where(eq(oddily.turnusId, turnusId))
      .orderBy(asc(oddily.position), asc(oddily.createdAt), asc(oddily.id));

    return rows.map((row) => new OddilEntity(row));
  }

  /**
   * List Oddíly across several Turnusy in display order.
   * @param turnusIds Turnus ids to read
   */
  public async listByTurnusIds(turnusIds: readonly string[]): Promise<OddilEntity[]> {
    if (turnusIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(oddily)
      .where(inArray(oddily.turnusId, [...turnusIds]))
      .orderBy(asc(oddily.position), asc(oddily.createdAt), asc(oddily.id));

    return rows.map((row) => new OddilEntity(row));
  }

  /**
   * Get an Oddíl within a Turnus, or null when missing.
   * @param turnusId Turnus id
   * @param id Oddíl id
   */
  public async getByIdInTurnus(turnusId: string, id: string): Promise<OddilEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(oddily)
      .where(and(eq(oddily.turnusId, turnusId), eq(oddily.id, id)));

    return row === undefined ? null : new OddilEntity(row);
  }

  /**
   * Get an Oddíl within a Turnus and lock it for share until the unit of work ends, so a concurrent delete
   * cannot race an assignment insert and trigger a foreign-key error.
   * @param turnusId Turnus id
   * @param id Oddíl id
   */
  public async getByIdInTurnusForShare(turnusId: string, id: string): Promise<OddilEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(oddily)
      .where(and(eq(oddily.turnusId, turnusId), eq(oddily.id, id)))
      .for('share');

    return row === undefined ? null : new OddilEntity(row);
  }

  /**
   * Get an Oddíl within a Turnus, or throw if missing.
   * @param turnusId Turnus id
   * @param id Oddíl id
   * @throws {NotFoundException} when no Oddíl with this id belongs to the Turnus
   */
  public async getByIdInTurnusOrThrow(turnusId: string, id: string): Promise<OddilEntity> {
    const found = await this.getByIdInTurnus(turnusId, id);

    if (found === null) {
      throw new NotFoundException();
    }

    return found;
  }

  /**
   * Create an Oddíl in a Turnus.
   * @param input Turnus id, name, position and creation timestamp
   * @throws {Error} when the database returns no row
   */
  public async create(input: {
    turnusId: string;
    name: string;
    position: number;
    createdAt: Date;
  }): Promise<OddilEntity> {
    const [row] = await this.unitOfWork.db
      .insert(oddily)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Oddíl was not created');
    }

    return new OddilEntity(row);
  }

  /**
   * Rename an Oddíl within a Turnus.
   * @param turnusId Turnus id
   * @param id Oddíl id
   * @param name new Oddíl name
   * @throws {NotFoundException} when no Oddíl with this id belongs to the Turnus
   */
  public async rename(turnusId: string, id: string, name: string): Promise<OddilEntity> {
    const [row] = await this.unitOfWork.db
      .update(oddily)
      .set({ name })
      .where(and(eq(oddily.turnusId, turnusId), eq(oddily.id, id)))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new OddilEntity(row);
  }

  /**
   * Persist new zero-based positions for a Turnus's Oddíly.
   * @param turnusId Turnus id
   * @param orderedIds Oddíl ids in their new order
   */
  public async setPositions(turnusId: string, orderedIds: readonly string[]): Promise<void> {
    for (const [position, id] of orderedIds.entries()) {
      await this.unitOfWork.db
        .update(oddily)
        .set({ position })
        .where(and(eq(oddily.turnusId, turnusId), eq(oddily.id, id)));
    }
  }

  /**
   * Delete an Oddíl within a Turnus; its assignments cascade back to Unassigned.
   * @param turnusId Turnus id
   * @param id Oddíl id
   * @throws {NotFoundException} when no Oddíl with this id belongs to the Turnus
   */
  public async remove(turnusId: string, id: string): Promise<void> {
    const removed = await this.unitOfWork.db
      .delete(oddily)
      .where(and(eq(oddily.turnusId, turnusId), eq(oddily.id, id)))
      .returning({ id: oddily.id });

    if (removed.length === 0) {
      throw new NotFoundException();
    }
  }

  /**
   * Map Participant ids to their assigned Oddíl ids.
   * @param participantIds Participant ids to read
   */
  public async listAssignmentsOf(participantIds: readonly string[]): Promise<Map<string, string>> {
    if (participantIds.length === 0) {
      return new Map();
    }

    const rows = await this.unitOfWork.db
      .select({ participantId: oddilAssignments.participantId, oddilId: oddilAssignments.oddilId })
      .from(oddilAssignments)
      .where(inArray(oddilAssignments.participantId, [...participantIds]));

    return new Map(rows.map(({ participantId, oddilId }) => [participantId, oddilId]));
  }

  /**
   * Assign a Participant to an Oddíl, replacing any prior assignment.
   * @param participantId Participant id
   * @param oddilId target Oddíl id
   * @param createdAt timestamp
   */
  public async upsertAssignment(participantId: string, oddilId: string, createdAt: Date): Promise<void> {
    await this.unitOfWork.db
      .insert(oddilAssignments)
      .values({
        organisationId: this.unitOfWork.organisationId,
        participantId,
        oddilId,
        createdAt,
      })
      .onConflictDoUpdate({
        target: oddilAssignments.participantId,
        set: { oddilId },
      });
  }

  /**
   * Remove a Participant's Oddíl assignment, returning them to Unassigned.
   * @param participantId Participant id
   */
  public async removeAssignment(participantId: string): Promise<void> {
    await this.unitOfWork.db.delete(oddilAssignments).where(eq(oddilAssignments.participantId, participantId));
  }

  /**
   * Map Participant ids to their Oddíly note rows.
   * @param participantIds Participant ids to read
   */
  public async listNotesOf(participantIds: readonly string[]): Promise<Map<string, OddilNoteRow>> {
    if (participantIds.length === 0) {
      return new Map();
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(oddilNotes)
      .where(inArray(oddilNotes.participantId, [...participantIds]));

    return new Map(rows.map((row) => [row.participantId, row]));
  }

  /**
   * Get a Participant's Oddíly note row, or null when none exists.
   * @param participantId Participant id
   */
  public async getNote(participantId: string): Promise<OddilNoteRow | null> {
    const [row] = await this.unitOfWork.db.select().from(oddilNotes).where(eq(oddilNotes.participantId, participantId));

    return row ?? null;
  }

  /**
   * Create or update a Participant's Oddíly note and campFriendHandled flag.
   * @param participantId Participant id
   * @param input note text, handled flag and timestamp
   * @throws {Error} when the database returns no row
   */
  public async upsertNote(
    participantId: string,
    input: { note: string; campFriendHandled: boolean; updatedAt: Date },
  ): Promise<OddilNoteRow> {
    const [row] = await this.unitOfWork.db
      .insert(oddilNotes)
      .values({
        organisationId: this.unitOfWork.organisationId,
        participantId,
        note: input.note,
        campFriendHandled: input.campFriendHandled,
        updatedAt: input.updatedAt,
      })
      .onConflictDoUpdate({
        target: oddilNotes.participantId,
        set: { note: input.note, campFriendHandled: input.campFriendHandled, updatedAt: input.updatedAt },
      })
      .returning();

    if (row === undefined) {
      throw new Error('The Oddíl note was not saved');
    }

    return row;
  }

  /**
   * Delete a Participant's Oddíly note row when both fields return to their defaults.
   * @param participantId Participant id
   */
  public async removeNote(participantId: string): Promise<void> {
    await this.unitOfWork.db.delete(oddilNotes).where(eq(oddilNotes.participantId, participantId));
  }

  /**
   * List all Friend preference edges touching any of the given Participants.
   * @param participantIds Participant ids to query
   */
  public async listFriendEdgesOf(participantIds: readonly string[]): Promise<FriendEdge[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const ids = [...participantIds];

    return this.unitOfWork.db
      .select({
        participantId: friendPreferences.participantId,
        friendParticipantId: friendPreferences.friendParticipantId,
      })
      .from(friendPreferences)
      .where(or(inArray(friendPreferences.participantId, ids), inArray(friendPreferences.friendParticipantId, ids)));
  }

  /**
   * Insert canonical Friend preference pairs, ignoring any that already exist.
   * @param pairs unordered Participant id pairs to link
   * @param createdAt timestamp
   */
  public async addFriendPairs(pairs: readonly [string, string][], createdAt: Date): Promise<void> {
    if (pairs.length === 0) {
      return;
    }

    const organisationId = this.unitOfWork.organisationId;

    await this.unitOfWork.db
      .insert(friendPreferences)
      .values(
        pairs.map(([a, b]) => {
          const [participantId, friendParticipantId] = canonicalFriendPair(a, b);

          return { organisationId, participantId, friendParticipantId, createdAt };
        }),
      )
      .onConflictDoNothing();
  }

  /**
   * Remove specific canonical Friend preference pairs.
   * @param pairs unordered Participant id pairs to unlink
   */
  public async removeFriendPairs(pairs: readonly [string, string][]): Promise<void> {
    if (pairs.length === 0) {
      return;
    }

    const predicates = pairs.map(([a, b]) => {
      const [participantId, friendParticipantId] = canonicalFriendPair(a, b);

      return and(
        eq(friendPreferences.participantId, participantId),
        eq(friendPreferences.friendParticipantId, friendParticipantId),
      );
    });

    await this.unitOfWork.db.delete(friendPreferences).where(or(...predicates));
  }

  /**
   * Clear Turnus-bound Oddíl assignments and Friend preferences for Participants leaving a Turnus.
   * @param participantIds Participant ids whose Turnus-bound state is removed
   * @returns true when at least one Oddíl assignment or Friend preference was removed
   */
  public async clearTurnusStateForParticipants(participantIds: readonly string[]): Promise<boolean> {
    if (participantIds.length === 0) {
      return false;
    }

    const ids = [...participantIds];

    const removedAssignments = await this.unitOfWork.db
      .delete(oddilAssignments)
      .where(inArray(oddilAssignments.participantId, ids))
      .returning({ id: oddilAssignments.id });
    const removedFriends = await this.unitOfWork.db
      .delete(friendPreferences)
      .where(or(inArray(friendPreferences.participantId, ids), inArray(friendPreferences.friendParticipantId, ids)))
      .returning({ id: friendPreferences.id });

    return removedAssignments.length > 0 || removedFriends.length > 0;
  }
}
