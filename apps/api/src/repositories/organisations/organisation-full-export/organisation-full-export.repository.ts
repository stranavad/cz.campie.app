import { Injectable } from '@nestjs/common';
import { and, desc, eq, gt, inArray, lte, or, sql } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { organisationFullExports } from '../../../db/schema.ts';
import { OrganisationFullExportEntity } from './organisation-full-export.entity.ts';

@Injectable()
export class OrganisationFullExportRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Create a pending full Organisation export record in the current Organisation.
   * @param input requesting admin and creation timestamp
   * @throws {Error} when the database returns no row
   */
  public async create(input: {
    readonly requestedByAdminId: string;
    readonly createdAt: Date;
  }): Promise<OrganisationFullExportEntity> {
    const [row] = await this.unitOfWork.db
      .insert(organisationFullExports)
      .values({
        organisationId: this.unitOfWork.organisationId,
        requestedByAdminId: input.requestedByAdminId,
        status: 'pending',
        createdAt: input.createdAt,
      })
      .returning();

    if (row === undefined) {
      throw new Error('The full Organisation export record was not created');
    }

    return new OrganisationFullExportEntity(row);
  }

  /**
   * Get one full Organisation export by id in the current Organisation.
   * @param id export id
   */
  public async getById(id: string): Promise<OrganisationFullExportEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(organisationFullExports)
      .where(eq(organisationFullExports.id, id));

    return row === undefined ? null : new OrganisationFullExportEntity(row);
  }

  /**
   * Lock one full Organisation export row for update in the current Organisation.
   * @param id export id
   */
  public async getByIdForUpdate(id: string): Promise<OrganisationFullExportEntity | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(organisationFullExports)
      .where(eq(organisationFullExports.id, id))
      .for('update');

    return row === undefined ? null : new OrganisationFullExportEntity(row);
  }

  /**
   * List the most recent full Organisation exports requested by one admin, newest first.
   * @param adminId requesting admin id
   * @param limit maximum number of records to return
   */
  public async listByAdmin(adminId: string, limit: number): Promise<OrganisationFullExportEntity[]> {
    const rows = await this.unitOfWork.db
      .select()
      .from(organisationFullExports)
      .where(eq(organisationFullExports.requestedByAdminId, adminId))
      .orderBy(desc(organisationFullExports.createdAt), desc(organisationFullExports.id))
      .limit(limit);

    return rows.map((row) => new OrganisationFullExportEntity(row));
  }

  /**
   * Mark a full Organisation export ready with its stored encrypted ZIP file and 1-hour expiry.
   * @param id export id
   * @param input file id, plaintext ZIP size, completion time and expiry time
   */
  public async markReady(
    id: string,
    input: {
      readonly fileId: string;
      readonly sizeBytes: number;
      readonly completedAt: Date;
      readonly expiresAt: Date;
    },
  ): Promise<void> {
    await this.unitOfWork.db
      .update(organisationFullExports)
      .set({
        status: 'ready',
        fileId: input.fileId,
        sizeBytes: input.sizeBytes,
        completedAt: input.completedAt,
        expiresAt: input.expiresAt,
      })
      .where(eq(organisationFullExports.id, id));
  }

  /**
   * Mark a full Organisation export failed when the background builder throws.
   * @param id export id
   */
  public async markFailed(id: string): Promise<void> {
    await this.unitOfWork.db
      .update(organisationFullExports)
      .set({ status: 'failed' })
      .where(eq(organisationFullExports.id, id));
  }

  /**
   * Lock all expired ready exports (past expiresAt) and stuck pending exports (older than pendingBefore)
   * in the current Organisation so housekeeping can expire them and delete their stored files.
   * @param now current time
   * @param pendingBefore cutoff for stuck pending rows
   */
  public async lockExpired(
    now: Date,
    pendingBefore: Date,
  ): Promise<{ readonly id: string; readonly fileId: string | null }[]> {
    return this.unitOfWork.db
      .select({ id: organisationFullExports.id, fileId: organisationFullExports.fileId })
      .from(organisationFullExports)
      .where(
        or(
          and(eq(organisationFullExports.status, 'ready'), lte(organisationFullExports.expiresAt, now)),
          and(eq(organisationFullExports.status, 'pending'), lte(organisationFullExports.createdAt, pendingBefore)),
        ),
      )
      .for('update', { skipLocked: true });
  }

  /**
   * Serialise full-export starts per Organisation within the current transaction so two concurrent requests
   * cannot both pass the pending check and start parallel builds.
   */
  public async lockStart(): Promise<void> {
    await this.unitOfWork.db.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`full-export:${this.unitOfWork.organisationId}`}, 0))`,
    );
  }

  /**
   * Tell whether the current Organisation already has a live pending full export newer than pendingAfter.
   * @param pendingAfter cutoff excluding stuck pending rows
   */
  public async hasPending(pendingAfter: Date): Promise<boolean> {
    const [row] = await this.unitOfWork.db
      .select({ id: organisationFullExports.id })
      .from(organisationFullExports)
      .where(and(eq(organisationFullExports.status, 'pending'), gt(organisationFullExports.createdAt, pendingAfter)))
      .limit(1);

    return row !== undefined;
  }

  /**
   * Lock every pending or ready full Organisation export in the current Organisation so erasure can expire
   * them and remove their stored ZIP files immediately.
   */
  public async lockActive(): Promise<{ readonly id: string; readonly fileId: string | null }[]> {
    return this.unitOfWork.db
      .select({ id: organisationFullExports.id, fileId: organisationFullExports.fileId })
      .from(organisationFullExports)
      .where(inArray(organisationFullExports.status, ['pending', 'ready']))
      .for('update');
  }

  /**
   * Mark the given full Organisation export records expired and detach their file references.
   * @param ids export ids
   */
  public async markExpired(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }

    await this.unitOfWork.db
      .update(organisationFullExports)
      .set({ status: 'expired', fileId: null })
      .where(inArray(organisationFullExports.id, [...ids]));
  }
}
