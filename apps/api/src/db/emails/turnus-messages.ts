import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import type { TurnusMessageAudienceFilter } from '@repo/schema/emails';

import { admins } from '../admins/admins.ts';
import { turnusy } from '../camps/turnusy.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';

// History of free-form messages sent by an admin to guardians of a Turnus.
export const turnusMessages = p.snakeCase.table.withRLS(
  'turnus_messages',
  {
    id: id(),
    organisationId: organisationId(),
    turnusId: p.uuid().notNull(),
    sentByAdminId: p.uuid().references(() => admins.id, { onDelete: 'set null' }),
    audienceFilter: p.jsonb().$type<TurnusMessageAudienceFilter>().notNull(),
    subject: p.text().notNull(),
    body: p.text().notNull(),
    recipientCount: p.integer().notNull(),
    skippedUndeliverableCount: p.integer().notNull(),
    sentAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p
      .foreignKey({
        name: 'turnus_messages_turnusy_fkey',
        columns: [table.organisationId, table.turnusId],
        foreignColumns: [turnusy.organisationId, turnusy.id],
      })
      .onDelete('cascade'),
    p.index('turnus_messages_turnus_id_sent_at_idx').on(table.turnusId, table.sentAt),
    p.check('turnus_messages_counts', sql`${table.recipientCount} >= 0 AND ${table.skippedUndeliverableCount} >= 0`),
    organisationPolicy(),
  ],
);
