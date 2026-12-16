import { Injectable } from '@nestjs/common';
import {
  and,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  ne,
  type InferInsertModel,
  type InferSelectModel,
  type SQL,
} from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { vedouciExports } from '../../../db/schema.ts';

export type VedouciExportRow = InferSelectModel<typeof vedouciExports>;
type VedouciExportInsert = InferInsertModel<typeof vedouciExports>;

/**
 * Match a column to a value, a missing one included.
 * @param column the column
 * @param value the value, or null for none
 */
function sameAs(column: AnyPgColumn, value: string | null): SQL {
  return value === null ? isNull(column) : eq(column, value);
}

@Injectable()
export class VedouciExportRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Record a Vedoucí export an admin started in the current Organisation, waiting for its job.
   * @param input admin id, Camp id, optional Turnus id, whether to include rodné číslo and creation time
   * @throws {Error} when the database returns no row
   */
  public async create(
    input: Pick<VedouciExportInsert, 'adminId' | 'campId' | 'turnusId' | 'includeBirthNumber' | 'createdAt'>,
  ): Promise<VedouciExportRow> {
    const [row] = await this.unitOfWork.db
      .insert(vedouciExports)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The Vedoucí export was not recorded');
    }

    return row;
  }

  /**
   * Get a Vedoucí export of the current Organisation.
   * @param id export id
   */
  public async getById(id: string): Promise<VedouciExportRow | null> {
    const [row] = await this.unitOfWork.db.select().from(vedouciExports).where(eq(vedouciExports.id, id));

    return row ?? null;
  }

  /**
   * Get a Vedoucí export of the current Organisation and lock it until the unit of work ends, so one job builds it.
   * @param id export id
   */
  public async getByIdForUpdate(id: string): Promise<VedouciExportRow | null> {
    const [row] = await this.unitOfWork.db.select().from(vedouciExports).where(eq(vedouciExports.id, id)).for('update');

    return row ?? null;
  }

  /**
   * Get the same Vedoucí export the admin started that is still waiting for its job.
   * @param adminId the admin
   * @param scope the Camp, optional Turnus and whether rodné číslo is included
   * @param since the oldest start still counted; one waiting longer failed
   */
  public async getPending(
    adminId: string,
    scope: Pick<VedouciExportRow, 'campId' | 'turnusId' | 'includeBirthNumber'>,
    since: Date,
  ): Promise<VedouciExportRow | null> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(vedouciExports)
      .where(
        and(
          eq(vedouciExports.adminId, adminId),
          eq(vedouciExports.campId, scope.campId),
          sameAs(vedouciExports.turnusId, scope.turnusId),
          eq(vedouciExports.includeBirthNumber, scope.includeBirthNumber),
          eq(vedouciExports.status, 'pending'),
          gt(vedouciExports.createdAt, since),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  /**
   * Mark a Vedoucí export ready with its stored encrypted spreadsheet.
   * @param id export id
   * @param fileId stored file id
   */
  public async complete(id: string, fileId: string): Promise<void> {
    await this.unitOfWork.db.update(vedouciExports).set({ status: 'ready', fileId }).where(eq(vedouciExports.id, id));
  }

  /**
   * List the current Organisation's Vedoucí exports started before an instant that have not expired yet,
   * locked until the unit of work ends.
   * @param before cutoff timestamp
   */
  public async lockUnexpiredBefore(before: Date): Promise<VedouciExportRow[]> {
    return this.unitOfWork.db
      .select()
      .from(vedouciExports)
      .where(and(ne(vedouciExports.status, 'expired'), lt(vedouciExports.createdAt, before)))
      .for('update');
  }

  /**
   * Mark Vedoucí exports expired and clear their file references.
   * @param ids export ids
   */
  public async expire(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }

    await this.unitOfWork.db
      .update(vedouciExports)
      .set({ status: 'expired', fileId: null })
      .where(inArray(vedouciExports.id, [...ids]));
  }
}
