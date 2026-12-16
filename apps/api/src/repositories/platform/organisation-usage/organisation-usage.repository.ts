import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, notInArray, sql } from 'drizzle-orm';

import { CAMP_MODULES, type CampModule } from '@repo/schema/camps';
import type { OrganisationUsageTurnus } from '@repo/schema/console';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import {
  camps,
  files,
  organisationUsageTotals,
  organisationUsageTurnusy,
  participants,
  registrations,
  turnusy,
} from '../../../db/schema.ts';

export interface OrganisationUsageSummary {
  readonly registeredParticipants: number;
  readonly cancelledParticipants: number;
  readonly activeModules: readonly CampModule[];
  readonly storedFileBytes: number;
  readonly updatedAt: Date | null;
  readonly turnusy: readonly OrganisationUsageTurnus[];
}

export const NO_USAGE: OrganisationUsageSummary = {
  registeredParticipants: 0,
  cancelledParticipants: 0,
  activeModules: [],
  storedFileBytes: 0,
  updatedAt: null,
  turnusy: [],
};

function canonicalModules(modules: readonly CampModule[]): CampModule[] {
  const enabled = new Set(modules);

  return CAMP_MODULES.filter((module) => enabled.has(module));
}

@Injectable()
export class OrganisationUsageRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * Recompute and upsert the current Organisation's usage summary rows from its own RLS-scoped tables.
   * @param updatedAt timestamp of the refresh
   */
  public async refreshCurrentOrganisation(updatedAt: Date): Promise<void> {
    const organisationId = this.unitOfWork.organisationId;
    const db = this.unitOfWork.db;

    const turnusRows = await db
      .select({
        campId: camps.id,
        campName: camps.name,
        campModules: camps.modules,
        turnusId: turnusy.id,
        turnusName: turnusy.name,
        turnusStartDate: turnusy.startDate,
        turnusEndDate: turnusy.endDate,
        registeredParticipants:
          sql<number>`count(${participants.id}) filter (where ${participants.status} = 'registered' and ${registrations.erasedAt} is null)`.mapWith(
            Number,
          ),
        cancelledParticipants:
          sql<number>`count(${participants.id}) filter (where ${participants.status} = 'cancelled')`.mapWith(Number),
      })
      .from(turnusy)
      .innerJoin(camps, eq(camps.id, turnusy.campId))
      .leftJoin(registrations, eq(registrations.turnusId, turnusy.id))
      .leftJoin(participants, eq(participants.registrationId, registrations.id))
      .groupBy(camps.id, camps.name, camps.modules, turnusy.id, turnusy.name, turnusy.startDate, turnusy.endDate);

    const campModuleRows = await db.select({ modules: camps.modules }).from(camps);
    const activeModules = canonicalModules(campModuleRows.flatMap(({ modules }) => modules));

    const [fileRow] = await db
      .select({ storedFileBytes: sql<number>`coalesce(sum(${files.size}), 0)`.mapWith(Number) })
      .from(files);
    const storedFileBytes = fileRow?.storedFileBytes ?? 0;

    if (turnusRows.length === 0) {
      await db.delete(organisationUsageTurnusy).where(eq(organisationUsageTurnusy.organisationId, organisationId));
    } else {
      const currentTurnusIds = turnusRows.map(({ turnusId }) => turnusId);

      await db
        .delete(organisationUsageTurnusy)
        .where(
          and(
            eq(organisationUsageTurnusy.organisationId, organisationId),
            notInArray(organisationUsageTurnusy.turnusId, currentTurnusIds),
          ),
        );

      await db
        .insert(organisationUsageTurnusy)
        .values(
          turnusRows.map((row) => ({
            organisationId,
            campId: row.campId,
            campName: row.campName,
            campModules: canonicalModules(row.campModules),
            turnusId: row.turnusId,
            turnusName: row.turnusName,
            turnusStartDate: row.turnusStartDate,
            turnusEndDate: row.turnusEndDate,
            registeredParticipants: row.registeredParticipants,
            cancelledParticipants: row.cancelledParticipants,
            updatedAt,
          })),
        )
        .onConflictDoUpdate({
          target: [organisationUsageTurnusy.organisationId, organisationUsageTurnusy.turnusId],
          set: {
            campId: sql`excluded.camp_id`,
            campName: sql`excluded.camp_name`,
            campModules: sql`excluded.camp_modules`,
            turnusName: sql`excluded.turnus_name`,
            turnusStartDate: sql`excluded.turnus_start_date`,
            turnusEndDate: sql`excluded.turnus_end_date`,
            registeredParticipants: sql`excluded.registered_participants`,
            cancelledParticipants: sql`excluded.cancelled_participants`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }

    await db
      .insert(organisationUsageTotals)
      .values({
        organisationId,
        activeModules,
        storedFileBytes,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: organisationUsageTotals.organisationId,
        set: {
          activeModules: sql`excluded.active_modules`,
          storedFileBytes: sql`excluded.stored_file_bytes`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }

  /**
   * Read an Organisation's usage summary from the platform summary tables.
   * @param organisationId the Organisation
   */
  public async getOf(organisationId: string): Promise<OrganisationUsageSummary> {
    const summaries = await this.summarise(organisationId);

    return summaries.get(organisationId) ?? NO_USAGE;
  }

  /**
   * Read every Organisation's usage summary from the platform summary tables; one without a refresh yet is
   * left out.
   */
  public listAll(): Promise<Map<string, OrganisationUsageSummary>> {
    return this.summarise();
  }

  /**
   * Read platform usage rows for one or all Organisations and aggregate per-Organisation totals.
   * @param organisationId optional Organisation id filter
   */
  private async summarise(organisationId?: string): Promise<Map<string, OrganisationUsageSummary>> {
    if (this.unitOfWork.inOrganisation) {
      throw new Error('Platform usage summaries cannot be read from an Organisation unit of work');
    }

    const db = this.unitOfWork.db;
    const totalsRows = await db
      .select()
      .from(organisationUsageTotals)
      .where(organisationId === undefined ? undefined : eq(organisationUsageTotals.organisationId, organisationId));
    const turnusRows = await db
      .select()
      .from(organisationUsageTurnusy)
      .where(organisationId === undefined ? undefined : eq(organisationUsageTurnusy.organisationId, organisationId))
      .orderBy(
        desc(organisationUsageTurnusy.turnusStartDate),
        asc(organisationUsageTurnusy.campName),
        asc(organisationUsageTurnusy.turnusName),
        asc(organisationUsageTurnusy.turnusId),
      );

    const turnusyByOrganisation = new Map<string, OrganisationUsageTurnus[]>();

    for (const row of turnusRows) {
      const list = turnusyByOrganisation.get(row.organisationId) ?? [];

      list.push({
        campId: row.campId,
        campName: row.campName,
        campModules: canonicalModules(row.campModules),
        turnusId: row.turnusId,
        turnusName: row.turnusName,
        turnusStartDate: row.turnusStartDate,
        turnusEndDate: row.turnusEndDate,
        registeredParticipants: row.registeredParticipants,
        cancelledParticipants: row.cancelledParticipants,
      });
      turnusyByOrganisation.set(row.organisationId, list);
    }

    const totalsByOrganisation = new Map(totalsRows.map((row) => [row.organisationId, row]));
    const organisationIds = new Set([...totalsByOrganisation.keys(), ...turnusyByOrganisation.keys()]);
    const result = new Map<string, OrganisationUsageSummary>();

    for (const id of organisationIds) {
      const totals = totalsByOrganisation.get(id);
      const rows = turnusyByOrganisation.get(id) ?? [];
      const registeredParticipants = rows.reduce((sum, row) => sum + row.registeredParticipants, 0);
      const cancelledParticipants = rows.reduce((sum, row) => sum + row.cancelledParticipants, 0);
      const activeModules =
        totals !== undefined
          ? canonicalModules(totals.activeModules)
          : canonicalModules(rows.flatMap((row) => row.campModules));

      result.set(id, {
        registeredParticipants,
        cancelledParticipants,
        activeModules,
        storedFileBytes: totals?.storedFileBytes ?? 0,
        updatedAt: totals?.updatedAt ?? null,
        turnusy: rows,
      });
    }

    return result;
  }
}
