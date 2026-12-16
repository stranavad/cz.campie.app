import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { turnusy } from '../camps/turnusy.ts';
import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';

// Append-only clinical log entry snapshotted to its Turnus at creation; edits add encrypted revisions and
// mistakes are soft-cancelled rather than deleted.
export const healthIncidents = p.snakeCase.table.withRLS(
  'health_incidents',
  {
    id: id(),
    organisationId: organisationId(),
    turnusId: p.uuid().notNull(),
    participantId: p.uuid().notNull(),
    occurredAt: p.timestamp({ withTimezone: true }).notNull(),
    visibleToGuardians: p.boolean().notNull().default(false),
    notifiedGuardiansAt: p.timestamp({ withTimezone: true }),
    cancelledAt: p.timestamp({ withTimezone: true }),
    cancelledByAdminId: p.uuid(),
    encryptedCancelReason: encrypted(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    createdByAdminId: p.uuid().notNull(),
  },
  (table) => [
    p.unique('health_incidents_organisation_id_id_key').on(table.organisationId, table.id),
    p.foreignKey({
      name: 'health_incidents_turnusy_fkey',
      columns: [table.organisationId, table.turnusId],
      foreignColumns: [turnusy.organisationId, turnusy.id],
    }),
    p.foreignKey({
      name: 'health_incidents_participants_fkey',
      columns: [table.organisationId, table.participantId],
      foreignColumns: [participants.organisationId, participants.id],
    }),
    p.index('health_incidents_turnus_id_occurred_at_idx').on(table.turnusId, table.occurredAt),
    p.index('health_incidents_participant_id_idx').on(table.participantId),
    p.check(
      'health_incidents_cancellation',
      sql`(${table.cancelledAt} IS NULL) = (${table.encryptedCancelReason} IS NULL) AND (${table.cancelledAt} IS NULL) = (${table.cancelledByAdminId} IS NULL)`,
    ),
    organisationPolicy(),
  ],
);
