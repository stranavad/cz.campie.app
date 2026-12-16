import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { campModule } from '../camps/camps.ts';
import { organisations } from '../organisations/organisations.ts';

// A platform table: hourly aggregated Participant counts and active Camp modules per Turnus for the
// operator console, without any personal data.
export const organisationUsageTurnusy = p.snakeCase.table(
  'organisation_usage_turnusy',
  {
    organisationId: p.uuid().notNull(),
    campId: p.uuid().notNull(),
    campName: p.text().notNull(),
    campModules: campModule()
      .array()
      .notNull()
      .default(sql`'{}'`),
    turnusId: p.uuid().notNull(),
    turnusName: p.text().notNull(),
    turnusStartDate: p.date({ mode: 'string' }).notNull(),
    turnusEndDate: p.date({ mode: 'string' }).notNull(),
    registeredParticipants: p.integer().notNull().default(0),
    cancelledParticipants: p.integer().notNull().default(0),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.primaryKey({ name: 'organisation_usage_turnusy_pkey', columns: [table.organisationId, table.turnusId] }),
    p
      .foreignKey({
        name: 'organisation_usage_turnusy_organisations_fkey',
        columns: [table.organisationId],
        foreignColumns: [organisations.id],
      })
      .onDelete('cascade'),
    p.check(
      'organisation_usage_turnusy_participants',
      sql`${table.registeredParticipants} >= 0 AND ${table.cancelledParticipants} >= 0`,
    ),
    p.check('organisation_usage_turnusy_dates', sql`${table.turnusEndDate} >= ${table.turnusStartDate}`),
  ],
);
