import type { InferSelectModel } from 'drizzle-orm';

import type { TickRemovalStatus, TickSide } from '@repo/schema/health';

import type { Encrypted } from '../../../core/encryption/cipher.ts';
import type { healthIncidentRevisions, healthIncidents, participantTicks } from '../../../db/schema.ts';

export type HealthIncidentSelectModel = InferSelectModel<typeof healthIncidents>;
export type HealthIncidentRevisionSelectModel = InferSelectModel<typeof healthIncidentRevisions>;
export type ParticipantTickSelectModel = InferSelectModel<typeof participantTicks>;

export class HealthIncidentEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly turnusId: string;
  public readonly participantId: string;
  public readonly occurredAt: Date;
  public readonly visibleToGuardians: boolean;
  public readonly notifiedGuardiansAt: Date | null;
  public readonly cancelledAt: Date | null;
  public readonly cancelledByAdminId: string | null;
  public readonly encryptedCancelReason: Encrypted | null;
  public readonly createdAt: Date;
  public readonly createdByAdminId: string;

  constructor(row: HealthIncidentSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.turnusId = row.turnusId;
    this.participantId = row.participantId;
    this.occurredAt = row.occurredAt;
    this.visibleToGuardians = row.visibleToGuardians;
    this.notifiedGuardiansAt = row.notifiedGuardiansAt;
    this.cancelledAt = row.cancelledAt;
    this.cancelledByAdminId = row.cancelledByAdminId;
    this.encryptedCancelReason = row.encryptedCancelReason;
    this.createdAt = row.createdAt;
    this.createdByAdminId = row.createdByAdminId;
  }
}

export class HealthIncidentRevisionEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly incidentId: string;
  public readonly revisionNumber: number;
  public readonly encryptedPayload: Encrypted;
  public readonly createdAt: Date;
  public readonly createdByAdminId: string;

  constructor(row: HealthIncidentRevisionSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.incidentId = row.incidentId;
    this.revisionNumber = row.revisionNumber;
    this.encryptedPayload = row.encryptedPayload;
    this.createdAt = row.createdAt;
    this.createdByAdminId = row.createdByAdminId;
  }
}

export class ParticipantTickEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly turnusId: string;
  public readonly participantId: string;
  public readonly sequenceNumber: number;
  public readonly side: TickSide;
  public readonly xPct: number;
  public readonly yPct: number;
  public readonly removalStatus: TickRemovalStatus;
  public readonly foundAt: Date;
  public readonly encryptedNote: Encrypted | null;
  public readonly foundByAdminId: string;
  public readonly cancelledAt: Date | null;
  public readonly cancelledByAdminId: string | null;
  public readonly encryptedCancelReason: Encrypted | null;
  public readonly createdAt: Date;

  constructor(row: ParticipantTickSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.turnusId = row.turnusId;
    this.participantId = row.participantId;
    this.sequenceNumber = row.sequenceNumber;
    this.side = row.side;
    this.xPct = row.xPct;
    this.yPct = row.yPct;
    this.removalStatus = row.removalStatus;
    this.foundAt = row.foundAt;
    this.encryptedNote = row.encryptedNote;
    this.foundByAdminId = row.foundByAdminId;
    this.cancelledAt = row.cancelledAt;
    this.cancelledByAdminId = row.cancelledByAdminId;
    this.encryptedCancelReason = row.encryptedCancelReason;
    this.createdAt = row.createdAt;
  }
}
