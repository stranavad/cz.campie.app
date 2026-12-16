import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { TICK_REMOVAL_STATUSES, TICK_SIDES } from '@repo/schema/health';

import { turnusy } from '../camps/turnusy.ts';
import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';

export const tickSide = p.pgEnum('tick_side', TICK_SIDES);
export const tickRemovalStatus = p.pgEnum('tick_removal_status', TICK_REMOVAL_STATUSES);

// Append-only Tick record snapshotted to its Turnus with sequential non-shifting per-Participant numbering;
// never updated in place for clinical fields and never shown in the Guardian portal.
export const participantTicks = p.snakeCase.table.withRLS(
  'participant_ticks',
  {
    id: id(),
    organisationId: organisationId(),
    turnusId: p.uuid().notNull(),
    participantId: p.uuid().notNull(),
    sequenceNumber: p.integer().notNull(),
    side: tickSide().notNull(),
    xPct: p.real().notNull(),
    yPct: p.real().notNull(),
    removalStatus: tickRemovalStatus().notNull(),
    foundAt: p.timestamp({ withTimezone: true }).notNull(),
    encryptedNote: encrypted(),
    foundByAdminId: p.uuid().notNull(),
    cancelledAt: p.timestamp({ withTimezone: true }),
    cancelledByAdminId: p.uuid(),
    encryptedCancelReason: encrypted(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('participant_ticks_participant_id_sequence_number_key').on(table.participantId, table.sequenceNumber),
    p.foreignKey({
      name: 'participant_ticks_turnusy_fkey',
      columns: [table.organisationId, table.turnusId],
      foreignColumns: [turnusy.organisationId, turnusy.id],
    }),
    p.foreignKey({
      name: 'participant_ticks_participants_fkey',
      columns: [table.organisationId, table.participantId],
      foreignColumns: [participants.organisationId, participants.id],
    }),
    p.index('participant_ticks_turnus_id_found_at_idx').on(table.turnusId, table.foundAt),
    p.check('participant_ticks_sequence_number', sql`${table.sequenceNumber} >= 1`),
    p.check(
      'participant_ticks_coords',
      sql`${table.xPct} >= 0 AND ${table.xPct} <= 100 AND ${table.yPct} >= 0 AND ${table.yPct} <= 100`,
    ),
    p.check(
      'participant_ticks_cancellation',
      sql`(${table.cancelledAt} IS NULL) = (${table.encryptedCancelReason} IS NULL) AND (${table.cancelledAt} IS NULL) = (${table.cancelledByAdminId} IS NULL)`,
    ),
    organisationPolicy(),
  ],
);
