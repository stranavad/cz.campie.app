import * as p from 'drizzle-orm/pg-core';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';

// Revocable child-scoped share link for relatives/grandparents to write Táborová pošta without portal login.
export const campLetterShareLinks = p.snakeCase.table.withRLS(
  'camp_letter_share_links',
  {
    id: id(),
    organisationId: organisationId(),
    participantId: p.uuid().notNull(),
    // Unique SHA-256 hex hash of the random bearer token; raw token is never persisted.
    tokenHash: p.text().notNull(),
    createdByEmail: p.text().notNull(),
    revokedAt: p.timestamp({ withTimezone: true }),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('camp_letter_share_links_organisation_id_id_key').on(table.organisationId, table.id),
    p.unique('camp_letter_share_links_token_hash_key').on(table.tokenHash),
    p
      .foreignKey({
        name: 'camp_letter_share_links_participants_fkey',
        columns: [table.organisationId, table.participantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p.index('camp_letter_share_links_participant_id_idx').on(table.participantId),
    organisationPolicy(),
  ],
);
