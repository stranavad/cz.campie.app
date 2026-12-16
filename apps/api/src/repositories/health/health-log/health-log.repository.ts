import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { TickRemovalStatus, TickSide } from '@repo/schema/health';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import type { Encrypted } from '../../../core/encryption/cipher.ts';
import { healthIncidentRevisions, healthIncidents, participantTicks } from '../../../db/schema.ts';
import { HealthIncidentEntity, HealthIncidentRevisionEntity, ParticipantTickEntity } from './health-log.entity.ts';

export interface CreateHealthIncidentRow {
  readonly id?: string;
  readonly turnusId: string;
  readonly participantId: string;
  readonly occurredAt: Date;
  readonly visibleToGuardians: boolean;
  readonly notifiedGuardiansAt: Date | null;
  readonly createdAt: Date;
  readonly createdByAdminId: string;
}

export interface CreateHealthIncidentRevisionRow {
  readonly incidentId: string;
  readonly revisionNumber: number;
  readonly encryptedPayload: Encrypted;
  readonly createdAt: Date;
  readonly createdByAdminId: string;
}

export interface UpdateHealthIncidentMetadata {
  readonly occurredAt: Date;
  readonly visibleToGuardians: boolean;
  readonly notifiedGuardiansAt?: Date;
}

export interface CreateParticipantTickRow {
  readonly id?: string;
  readonly turnusId: string;
  readonly participantId: string;
  readonly sequenceNumber: number;
  readonly side: TickSide;
  readonly xPct: number;
  readonly yPct: number;
  readonly removalStatus: TickRemovalStatus;
  readonly foundAt: Date;
  readonly encryptedNote: Encrypted | null;
  readonly foundByAdminId: string;
  readonly createdAt: Date;
}

export interface CancelLogRow {
  readonly cancelledAt: Date;
  readonly cancelledByAdminId: string;
  readonly encryptedCancelReason: Encrypted;
}

@Injectable()
export class HealthLogRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List Health incidents snapshotted to a Turnus, optionally filtered to one Participant and optionally
   * including soft-cancelled rows.
   * @param turnusId Turnus id
   * @param options optional Participant filter and cancelled inclusion flag
   */
  public async listIncidentsByTurnus(
    turnusId: string,
    options: { readonly participantId?: string; readonly includeCancelled: boolean },
  ): Promise<HealthIncidentEntity[]> {
    const conditions = [eq(healthIncidents.turnusId, turnusId)];

    if (options.participantId !== undefined) {
      conditions.push(eq(healthIncidents.participantId, options.participantId));
    }

    if (!options.includeCancelled) {
      conditions.push(isNull(healthIncidents.cancelledAt));
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(healthIncidents)
      .where(and(...conditions))
      .orderBy(desc(healthIncidents.occurredAt), desc(healthIncidents.createdAt), desc(healthIncidents.id));

    return rows.map((row) => new HealthIncidentEntity(row));
  }

  /**
   * List non-cancelled, Guardian-visible Health incidents for a set of Participants, newest first.
   * @param participantIds Participant ids
   */
  public async listSharedIncidentsByParticipants(participantIds: readonly string[]): Promise<HealthIncidentEntity[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(healthIncidents)
      .where(
        and(
          inArray(healthIncidents.participantId, [...participantIds]),
          eq(healthIncidents.visibleToGuardians, true),
          isNull(healthIncidents.cancelledAt),
        ),
      )
      .orderBy(desc(healthIncidents.occurredAt), desc(healthIncidents.createdAt), desc(healthIncidents.id));

    return rows.map((row) => new HealthIncidentEntity(row));
  }

  /**
   * Get a Health incident by id, or null when missing in the current Organisation.
   * @param id Health incident id
   */
  public async getIncidentById(id: string): Promise<HealthIncidentEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(healthIncidents).where(eq(healthIncidents.id, id));

    return row === undefined ? null : new HealthIncidentEntity(row);
  }

  /**
   * Get a Health incident by id, or throw 404.
   * @param id Health incident id
   * @throws {NotFoundException} when no Health incident has this id in the current Organisation
   */
  public async getIncidentByIdOrThrow(id: string): Promise<HealthIncidentEntity> {
    const incident = await this.getIncidentById(id);

    if (incident === null) {
      throw new NotFoundException();
    }

    return incident;
  }

  /**
   * Get and lock a Health incident row for update until the unit of work ends, or throw 404.
   * @param id Health incident id
   * @throws {NotFoundException} when no Health incident has this id in the current Organisation
   */
  public async lockIncidentByIdOrThrow(id: string): Promise<HealthIncidentEntity> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(healthIncidents)
      .where(eq(healthIncidents.id, id))
      .for('update');

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new HealthIncidentEntity(row);
  }

  /**
   * Insert a new Health incident header row, returning null if a row with the supplied id already exists.
   * @param input incident fields (optional client-supplied UUIDv7 id for idempotent retry)
   */
  public async createIncidentIfAbsent(input: CreateHealthIncidentRow): Promise<HealthIncidentEntity | null> {
    const [row] = await this.unitOfWork.db
      .insert(healthIncidents)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .onConflictDoNothing({ target: healthIncidents.id })
      .returning();

    return row === undefined ? null : new HealthIncidentEntity(row);
  }

  /**
   * Update mutable non-identifying metadata on a Health incident (occurredAt, Guardian visibility, notification time).
   * @param id Health incident id
   * @param input metadata updates
   * @throws {NotFoundException} when no Health incident has this id in the current Organisation
   */
  public async updateIncidentMetadata(id: string, input: UpdateHealthIncidentMetadata): Promise<HealthIncidentEntity> {
    const [row] = await this.unitOfWork.db
      .update(healthIncidents)
      .set(input)
      .where(eq(healthIncidents.id, id))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new HealthIncidentEntity(row);
  }

  /**
   * Soft-cancel a Health incident, preserving the row and all its revisions.
   * @param id Health incident id
   * @param input cancellation timestamp, actor and encrypted reason
   * @throws {NotFoundException} when no Health incident has this id in the current Organisation
   */
  public async cancelIncident(id: string, input: CancelLogRow): Promise<HealthIncidentEntity> {
    const [row] = await this.unitOfWork.db
      .update(healthIncidents)
      .set(input)
      .where(eq(healthIncidents.id, id))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new HealthIncidentEntity(row);
  }

  /**
   * Append an immutable encrypted revision row to a Health incident.
   * @param input revision fields
   * @throws {Error} when the database returns no row
   */
  public async createRevision(input: CreateHealthIncidentRevisionRow): Promise<HealthIncidentRevisionEntity> {
    const [row] = await this.unitOfWork.db
      .insert(healthIncidentRevisions)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('Failed to create health_incident_revisions row');
    }

    return new HealthIncidentRevisionEntity(row);
  }

  /**
   * List every revision of one Health incident, oldest revision first (1, 2, ...).
   * @param incidentId Health incident id
   */
  public async listRevisions(incidentId: string): Promise<HealthIncidentRevisionEntity[]> {
    const rows = await this.unitOfWork.db
      .select()
      .from(healthIncidentRevisions)
      .where(eq(healthIncidentRevisions.incidentId, incidentId))
      .orderBy(asc(healthIncidentRevisions.revisionNumber));

    return rows.map((row) => new HealthIncidentRevisionEntity(row));
  }

  /**
   * Batch-load the latest revision and total revision count for a set of Health incidents.
   * @param incidentIds Health incident ids
   */
  public async listLatestRevisionsOf(
    incidentIds: readonly string[],
  ): Promise<Map<string, { readonly latest: HealthIncidentRevisionEntity; readonly count: number }>> {
    if (incidentIds.length === 0) {
      return new Map();
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(healthIncidentRevisions)
      .where(inArray(healthIncidentRevisions.incidentId, [...incidentIds]))
      .orderBy(desc(healthIncidentRevisions.revisionNumber));

    const result = new Map<string, { latest: HealthIncidentRevisionEntity; count: number }>();

    for (const row of rows) {
      const existing = result.get(row.incidentId);

      if (existing === undefined) {
        result.set(row.incidentId, { latest: new HealthIncidentRevisionEntity(row), count: 1 });
      } else {
        existing.count += 1;
      }
    }

    return result;
  }

  /**
   * List Ticks snapshotted to a Turnus, optionally filtered to one Participant and optionally including
   * soft-cancelled rows.
   * @param turnusId Turnus id
   * @param options optional Participant filter and cancelled inclusion flag
   */
  public async listTicksByTurnus(
    turnusId: string,
    options: { readonly participantId?: string; readonly includeCancelled: boolean },
  ): Promise<ParticipantTickEntity[]> {
    const conditions = [eq(participantTicks.turnusId, turnusId)];

    if (options.participantId !== undefined) {
      conditions.push(eq(participantTicks.participantId, options.participantId));
    }

    if (!options.includeCancelled) {
      conditions.push(isNull(participantTicks.cancelledAt));
    }

    const rows = await this.unitOfWork.db
      .select()
      .from(participantTicks)
      .where(and(...conditions))
      .orderBy(desc(participantTicks.foundAt), desc(participantTicks.createdAt), desc(participantTicks.id));

    return rows.map((row) => new ParticipantTickEntity(row));
  }

  /**
   * Compute the next sequential, non-shifting Tick number for a Participant (caller must hold the Participant lock).
   * @param participantId Participant id
   */
  public async nextTickSequenceNumber(participantId: string): Promise<number> {
    const [row] = await this.unitOfWork.db
      .select({ next: sql<number>`coalesce(max(${participantTicks.sequenceNumber}), 0)::int + 1` })
      .from(participantTicks)
      .where(eq(participantTicks.participantId, participantId));

    return row?.next ?? 1;
  }

  /**
   * Insert a new append-only Tick row, returning null if a row with the supplied id already exists.
   * @param input Tick fields (optional client-supplied UUIDv7 id for idempotent retry)
   */
  public async createTickIfAbsent(input: CreateParticipantTickRow): Promise<ParticipantTickEntity | null> {
    const [row] = await this.unitOfWork.db
      .insert(participantTicks)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .onConflictDoNothing({ target: participantTicks.id })
      .returning();

    return row === undefined ? null : new ParticipantTickEntity(row);
  }

  /**
   * Get a Tick by id, or null when missing in the current Organisation.
   * @param id Tick id
   */
  public async getTickById(id: string): Promise<ParticipantTickEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(participantTicks).where(eq(participantTicks.id, id));

    return row === undefined ? null : new ParticipantTickEntity(row);
  }

  /**
   * Get a Tick by id, or throw 404.
   * @param id Tick id
   * @throws {NotFoundException} when no Tick has this id in the current Organisation
   */
  public async getTickByIdOrThrow(id: string): Promise<ParticipantTickEntity> {
    const tick = await this.getTickById(id);

    if (tick === null) {
      throw new NotFoundException();
    }

    return tick;
  }

  /**
   * Get and lock a Tick row for update until the unit of work ends, or throw 404.
   * @param id Tick id
   * @throws {NotFoundException} when no Tick has this id in the current Organisation
   */
  public async lockTickByIdOrThrow(id: string): Promise<ParticipantTickEntity> {
    const [row] = await this.unitOfWork.db
      .select()
      .from(participantTicks)
      .where(eq(participantTicks.id, id))
      .for('update');

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new ParticipantTickEntity(row);
  }

  /**
   * Soft-cancel a Tick, leaving all clinical fields and its sequence number untouched.
   * @param id Tick id
   * @param input cancellation timestamp, actor and encrypted reason
   * @throws {NotFoundException} when no Tick has this id in the current Organisation
   */
  public async cancelTick(id: string, input: CancelLogRow): Promise<ParticipantTickEntity> {
    const [row] = await this.unitOfWork.db
      .update(participantTicks)
      .set(input)
      .where(eq(participantTicks.id, id))
      .returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new ParticipantTickEntity(row);
  }
}
