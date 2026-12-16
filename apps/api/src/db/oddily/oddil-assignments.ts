import * as p from 'drizzle-orm/pg-core';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';
import { oddily } from './oddily.ts';

export const oddilAssignments = p.snakeCase.table.withRLS(
  'oddil_assignments',
  {
    id: id(),
    organisationId: organisationId(),
    participantId: p.uuid().notNull(),
    oddilId: p.uuid().notNull(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('oddil_assignments_participant_id_key').on(table.participantId),
    p.index('oddil_assignments_oddil_id_idx').on(table.oddilId),
    p
      .foreignKey({
        name: 'oddil_assignments_participants_fkey',
        columns: [table.organisationId, table.participantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p
      .foreignKey({
        name: 'oddil_assignments_oddily_fkey',
        columns: [table.organisationId, table.oddilId],
        foreignColumns: [oddily.organisationId, oddily.id],
      })
      .onDelete('cascade'),
    organisationPolicy(),
  ],
);
