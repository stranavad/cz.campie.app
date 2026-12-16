import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';

export const oddilNotes = p.snakeCase.table.withRLS(
  'oddil_notes',
  {
    id: id(),
    organisationId: organisationId(),
    participantId: p.uuid().notNull(),
    note: p.text().notNull().default(''),
    campFriendHandled: p.boolean().notNull().default(false),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('oddil_notes_participant_id_key').on(table.participantId),
    p
      .foreignKey({
        name: 'oddil_notes_participants_fkey',
        columns: [table.organisationId, table.participantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p.check('oddil_notes_note_length', sql`char_length(${table.note}) <= 5000`),
    organisationPolicy(),
  ],
);
