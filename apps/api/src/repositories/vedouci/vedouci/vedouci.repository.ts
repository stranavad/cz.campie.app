import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, sql, type InferSelectModel } from 'drizzle-orm';

import type { OddilVedouciSummary } from '@repo/schema/oddily';
import type { VypisStatus } from '@repo/schema/vedouci';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import type { Encrypted } from '../../../core/encryption/cipher.ts';
import { oddilVedouci, vedouci, vedouciDocuments, vedouciTurnusy } from '../../../db/schema.ts';
import { VedouciEntity } from './vedouci.entity.ts';

export type VedouciTurnusRow = InferSelectModel<typeof vedouciTurnusy>;
export type VedouciDocumentRow = InferSelectModel<typeof vedouciDocuments>;
export type OddilVedouciRow = InferSelectModel<typeof oddilVedouci>;

export interface VedouciWriteFields {
  readonly firstName: string;
  readonly lastName: string;
  readonly role: string | null;
  readonly birthDate: string | null;
  readonly encryptedBirthNumber: Encrypted | null;
  readonly address: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly bankAccount: string | null;
}

export interface UpdateVypisInput {
  readonly vypisStatus: VypisStatus;
  readonly vypisIssueDate: string | null;
  readonly vypisCheckedAt: Date | null;
  readonly vypisCheckedByAdminId: string | null;
  readonly vypisFileId?: string | null;
}

@Injectable()
export class VedouciRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List a Camp's Vedoucí ordered by surname, first name and id.
   * @param campId Camp id
   */
  public async listByCamp(campId: string): Promise<VedouciEntity[]> {
    const rows = await this.unitOfWork.db
      .select()
      .from(vedouci)
      .where(eq(vedouci.campId, campId))
      .orderBy(asc(vedouci.lastName), asc(vedouci.firstName), asc(vedouci.id));

    return rows.map((row) => new VedouciEntity(row));
  }

  /**
   * Get a Vedoucí by id, or null when missing.
   * @param id Vedoucí id
   */
  public async getById(id: string): Promise<VedouciEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(vedouci).where(eq(vedouci.id, id));

    return row === undefined ? null : new VedouciEntity(row);
  }

  /**
   * Get a Vedoucí by id, or throw if missing.
   * @param id Vedoucí id
   * @throws {NotFoundException} when no Vedoucí with this id exists in the current Organisation
   */
  public async getByIdOrThrow(id: string): Promise<VedouciEntity> {
    const found = await this.getById(id);

    if (found === null) {
      throw new NotFoundException();
    }

    return found;
  }

  /**
   * Lock a Vedoucí row for update until the unit of work ends, or throw if missing.
   * @param id Vedoucí id
   * @throws {NotFoundException} when no Vedoucí with this id exists in the current Organisation
   */
  public async lockByIdOrThrow(id: string): Promise<VedouciEntity> {
    const [row] = await this.unitOfWork.db.select().from(vedouci).where(eq(vedouci.id, id)).for('update');

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new VedouciEntity(row);
  }

  /**
   * Create a Vedoucí record in a Camp.
   * @param campId Camp id
   * @param fields personal and contact fields
   * @param now creation timestamp
   * @throws {Error} when the database returns no row
   */
  public async create(campId: string, fields: VedouciWriteFields, now: Date): Promise<VedouciEntity> {
    const [row] = await this.unitOfWork.db
      .insert(vedouci)
      .values({
        organisationId: this.unitOfWork.organisationId,
        campId,
        ...fields,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (row === undefined) {
      throw new Error('The Vedoucí record was not created');
    }

    return new VedouciEntity(row);
  }

  /**
   * Update a Vedoucí's personal and contact fields.
   * @param id Vedoucí id
   * @param fields updated fields
   * @param now update timestamp
   * @throws {NotFoundException} when no Vedoucí with this id exists in the current Organisation
   */
  public async update(id: string, fields: VedouciWriteFields, now: Date): Promise<VedouciEntity> {
    const [row] = await this.unitOfWork.db
      .update(vedouci)
      .set({ ...fields, updatedAt: now })
      .where(eq(vedouci.id, id))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new VedouciEntity(row);
  }

  /**
   * Delete a Vedoucí record; assignments and Leader document rows cascade (stored files must be deleted via FileService).
   * @param id Vedoucí id
   * @throws {NotFoundException} when no Vedoucí with this id exists in the current Organisation
   */
  public async remove(id: string): Promise<void> {
    const removed = await this.unitOfWork.db.delete(vedouci).where(eq(vedouci.id, id)).returning({ id: vedouci.id });

    if (removed.length === 0) {
      throw new NotFoundException();
    }
  }

  /**
   * List all Turnus assignments for the given Vedoucí ids.
   * @param vedouciIds Vedoucí ids
   */
  public async listAssignmentsOf(vedouciIds: readonly string[]): Promise<VedouciTurnusRow[]> {
    if (vedouciIds.length === 0) {
      return [];
    }

    return this.unitOfWork.db
      .select()
      .from(vedouciTurnusy)
      .where(inArray(vedouciTurnusy.vedouciId, [...vedouciIds]));
  }

  /**
   * Get one Vedoucí's Turnus assignment, or null when not assigned to that Turnus.
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   */
  public async getAssignment(vedouciId: string, turnusId: string): Promise<VedouciTurnusRow | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(vedouciTurnusy)
      .where(and(eq(vedouciTurnusy.vedouciId, vedouciId), eq(vedouciTurnusy.turnusId, turnusId)));

    return row ?? null;
  }

  /**
   * Get one Vedoucí's Turnus assignment, or throw if not assigned.
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   * @throws {NotFoundException} when the Vedoucí is not assigned to the Turnus
   */
  public async getAssignmentOrThrow(vedouciId: string, turnusId: string): Promise<VedouciTurnusRow> {
    const found = await this.getAssignment(vedouciId, turnusId);

    if (found === null) {
      throw new NotFoundException();
    }

    return found;
  }

  /**
   * Insert Turnus assignments for a Vedoucí, ignoring duplicates.
   * @param vedouciId Vedoucí id
   * @param turnusIds Turnus ids to add
   */
  public async addTurnusAssignments(vedouciId: string, turnusIds: readonly string[]): Promise<void> {
    if (turnusIds.length === 0) {
      return;
    }

    const organisationId = this.unitOfWork.organisationId;

    await this.unitOfWork.db
      .insert(vedouciTurnusy)
      .values(turnusIds.map((turnusId) => ({ organisationId, vedouciId, turnusId })))
      .onConflictDoNothing();
  }

  /**
   * Remove Turnus assignments for a Vedoucí; associated Oddíl assignments cascade automatically.
   * @param vedouciId Vedoucí id
   * @param turnusIds Turnus ids to remove
   */
  public async removeTurnusAssignments(vedouciId: string, turnusIds: readonly string[]): Promise<void> {
    if (turnusIds.length === 0) {
      return;
    }

    await this.unitOfWork.db
      .delete(vedouciTurnusy)
      .where(and(eq(vedouciTurnusy.vedouciId, vedouciId), inArray(vedouciTurnusy.turnusId, [...turnusIds])));
  }

  /**
   * Update 2027 výpis verification columns on a Turnus assignment.
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   * @param input updated výpis fields
   * @throws {NotFoundException} when the Vedoucí is not assigned to the Turnus
   */
  public async updateVypis(vedouciId: string, turnusId: string, input: UpdateVypisInput): Promise<VedouciTurnusRow> {
    const patch = {
      vypisStatus: input.vypisStatus,
      vypisIssueDate: input.vypisIssueDate,
      vypisCheckedAt: input.vypisCheckedAt,
      vypisCheckedByAdminId: input.vypisCheckedByAdminId,
      ...(input.vypisFileId === undefined ? {} : { vypisFileId: input.vypisFileId }),
    };

    const [row] = await this.unitOfWork.db
      .update(vedouciTurnusy)
      .set(patch)
      .where(and(eq(vedouciTurnusy.vedouciId, vedouciId), eq(vedouciTurnusy.turnusId, turnusId)))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return row;
  }

  /**
   * Set or clear the encrypted výpis scan file id on a Turnus assignment.
   * @param vedouciId Vedoucí id
   * @param turnusId Turnus id
   * @param vypisFileId file id or null
   * @throws {NotFoundException} when the Vedoucí is not assigned to the Turnus
   */
  public async setVypisFile(
    vedouciId: string,
    turnusId: string,
    vypisFileId: string | null,
  ): Promise<VedouciTurnusRow> {
    const [row] = await this.unitOfWork.db
      .update(vedouciTurnusy)
      .set({ vypisFileId })
      .where(and(eq(vedouciTurnusy.vedouciId, vedouciId), eq(vedouciTurnusy.turnusId, turnusId)))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return row;
  }

  /**
   * Scrub personal data from append-only audit_entries of an already-deleted Vedoucí via SECURITY DEFINER.
   * @param vedouciId deleted Vedoucí id
   */
  public async scrubAuditEntries(vedouciId: string): Promise<void> {
    await this.unitOfWork.db.execute(sql`select scrub_vedouci_audit_entries(${vedouciId})`);
  }

  /**
   * Atomically delete all Turnus assignments for a Turnus (cascading their Oddíl assignments) and return
   * every attached výpis scan file id so the caller deletes them through FileService with zero orphans.
   * @param turnusId Turnus id
   */
  public async removeAssignmentsByTurnus(turnusId: string): Promise<string[]> {
    const rows = await this.unitOfWork.db
      .delete(vedouciTurnusy)
      .where(eq(vedouciTurnusy.turnusId, turnusId))
      .returning({ vypisFileId: vedouciTurnusy.vypisFileId });

    return rows.flatMap(({ vypisFileId }) => (vypisFileId === null ? [] : [vypisFileId]));
  }

  /**
   * List minimal identities of all Vedoucí assigned to a Turnus, for the Oddíly board.
   * @param turnusId Turnus id
   */
  public async listTurnusVedouciSummary(turnusId: string): Promise<OddilVedouciSummary[]> {
    const rows = await this.unitOfWork.db
      .select({
        id: vedouci.id,
        firstName: vedouci.firstName,
        lastName: vedouci.lastName,
        role: vedouci.role,
      })
      .from(vedouciTurnusy)
      .innerJoin(vedouci, eq(vedouci.id, vedouciTurnusy.vedouciId))
      .where(eq(vedouciTurnusy.turnusId, turnusId));

    return rows.toSorted(
      (one, other) =>
        one.lastName.localeCompare(other.lastName, 'cs') ||
        one.firstName.localeCompare(other.firstName, 'cs') ||
        one.id.localeCompare(other.id),
    );
  }

  /**
   * List Turnus-assigned Vedoucí with name and optional birthDate strictly for Bezinfekčnost vedoucích,
   * deliberately never selecting encrypted rodné číslo or contact columns. Canonical Czech-locale sorting is
   * performed by `buildBezinfekcnostVedoucich`.
   * @param turnusId Turnus id
   */
  public async listTurnusVedouciForBezinfekcnost(
    turnusId: string,
  ): Promise<{ id: string; firstName: string; lastName: string; birthDate: string | null }[]> {
    return this.unitOfWork.db
      .select({
        id: vedouci.id,
        firstName: vedouci.firstName,
        lastName: vedouci.lastName,
        birthDate: vedouci.birthDate,
      })
      .from(vedouciTurnusy)
      .innerJoin(vedouci, eq(vedouci.id, vedouciTurnusy.vedouciId))
      .where(eq(vedouciTurnusy.turnusId, turnusId));
  }

  /**
   * List Leader documents of the given Vedoucí ordered oldest first.
   * @param vedouciIds Vedoucí ids
   */
  public async listDocumentsOf(vedouciIds: readonly string[]): Promise<VedouciDocumentRow[]> {
    if (vedouciIds.length === 0) {
      return [];
    }

    return this.unitOfWork.db
      .select()
      .from(vedouciDocuments)
      .where(inArray(vedouciDocuments.vedouciId, [...vedouciIds]))
      .orderBy(asc(vedouciDocuments.createdAt), asc(vedouciDocuments.id));
  }

  /**
   * Get one Leader document belonging to a Vedoucí, or throw if missing.
   * @param vedouciId Vedoucí id
   * @param documentId Leader document id
   * @throws {NotFoundException} when no matching Leader document exists
   */
  public async getDocumentOrThrow(vedouciId: string, documentId: string): Promise<VedouciDocumentRow> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(vedouciDocuments)
      .where(and(eq(vedouciDocuments.vedouciId, vedouciId), eq(vedouciDocuments.id, documentId)));

    if (row === undefined) {
      throw new NotFoundException();
    }

    return row;
  }

  /**
   * Create a Leader document row.
   * @param input Vedoucí id, display name, stored file id and timestamp
   * @throws {Error} when the database returns no row
   */
  public async createDocument(input: {
    vedouciId: string;
    name: string;
    fileId: string;
    createdAt: Date;
  }): Promise<VedouciDocumentRow> {
    const [row] = await this.unitOfWork.db
      .insert(vedouciDocuments)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Leader document was not created');
    }

    return row;
  }

  /**
   * Rename a Leader document.
   * @param vedouciId Vedoucí id
   * @param documentId Leader document id
   * @param name new display name
   * @throws {NotFoundException} when no matching Leader document exists
   */
  public async renameDocument(vedouciId: string, documentId: string, name: string): Promise<VedouciDocumentRow> {
    const [row] = await this.unitOfWork.db
      .update(vedouciDocuments)
      .set({ name })
      .where(and(eq(vedouciDocuments.vedouciId, vedouciId), eq(vedouciDocuments.id, documentId)))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return row;
  }

  /**
   * Delete a Leader document row and return it so the caller deletes its stored file via FileService.
   * @param vedouciId Vedoucí id
   * @param documentId Leader document id
   * @throws {NotFoundException} when no matching Leader document exists
   */
  public async removeDocument(vedouciId: string, documentId: string): Promise<VedouciDocumentRow> {
    const [row] = await this.unitOfWork.db
      .delete(vedouciDocuments)
      .where(and(eq(vedouciDocuments.vedouciId, vedouciId), eq(vedouciDocuments.id, documentId)))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return row;
  }

  /**
   * List all Oddíl-Vedoucí assignments in a Turnus.
   * @param turnusId Turnus id
   */
  public async listOddilAssignmentsByTurnus(turnusId: string): Promise<OddilVedouciRow[]> {
    return this.unitOfWork.db.select().from(oddilVedouci).where(eq(oddilVedouci.turnusId, turnusId));
  }

  /**
   * List all Oddíl-Vedoucí assignments for the given Vedoucí ids across Turnusy.
   * @param vedouciIds Vedoucí ids
   */
  public async listOddilAssignmentsOfVedouci(vedouciIds: readonly string[]): Promise<OddilVedouciRow[]> {
    if (vedouciIds.length === 0) {
      return [];
    }

    return this.unitOfWork.db
      .select()
      .from(oddilVedouci)
      .where(inArray(oddilVedouci.vedouciId, [...vedouciIds]));
  }

  /**
   * Get a Vedoucí's current Oddíl assignment in a Turnus, or null when unassigned.
   * @param turnusId Turnus id
   * @param vedouciId Vedoucí id
   */
  public async getOddilAssignment(turnusId: string, vedouciId: string): Promise<OddilVedouciRow | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(oddilVedouci)
      .where(and(eq(oddilVedouci.turnusId, turnusId), eq(oddilVedouci.vedouciId, vedouciId)));

    return row ?? null;
  }

  /**
   * Assign a Turnus-assigned Vedoucí to an Oddíl, replacing any prior Oddíl in that Turnus.
   * @param turnusId Turnus id
   * @param vedouciId Vedoucí id
   * @param oddilId target Oddíl id
   * @param createdAt timestamp
   */
  public async upsertOddilAssignment(
    turnusId: string,
    vedouciId: string,
    oddilId: string,
    createdAt: Date,
  ): Promise<void> {
    await this.unitOfWork.db
      .insert(oddilVedouci)
      .values({
        organisationId: this.unitOfWork.organisationId,
        turnusId,
        oddilId,
        vedouciId,
        createdAt,
      })
      .onConflictDoUpdate({
        target: [oddilVedouci.turnusId, oddilVedouci.vedouciId],
        set: { oddilId },
      });
  }

  /**
   * Remove a Vedoucí's Oddíl assignment in a Turnus.
   * @param turnusId Turnus id
   * @param vedouciId Vedoucí id
   */
  public async removeOddilAssignment(turnusId: string, vedouciId: string): Promise<void> {
    await this.unitOfWork.db
      .delete(oddilVedouci)
      .where(and(eq(oddilVedouci.turnusId, turnusId), eq(oddilVedouci.vedouciId, vedouciId)));
  }
}
