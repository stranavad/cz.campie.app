import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';

// Symmetric pairs stored once in canonical order (participant_id < friend_participant_id).
export const friendPreferences = p.snakeCase.table.withRLS(
  'friend_preferences',
  {
    id: id(),
    organisationId: organisationId(),
    participantId: p.uuid().notNull(),
    friendParticipantId: p.uuid().notNull(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p
      .unique('friend_preferences_organisation_id_pair_key')
      .on(table.organisationId, table.participantId, table.friendParticipantId),
    p.index('friend_preferences_friend_participant_id_idx').on(table.friendParticipantId),
    p
      .foreignKey({
        name: 'friend_preferences_participant_fkey',
        columns: [table.organisationId, table.participantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p
      .foreignKey({
        name: 'friend_preferences_friend_participant_fkey',
        columns: [table.organisationId, table.friendParticipantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p.check('friend_preferences_distinct', sql`${table.participantId} <> ${table.friendParticipantId}`),
    p.check('friend_preferences_canonical_order', sql`${table.participantId} < ${table.friendParticipantId}`),
    organisationPolicy(),
  ],
);
