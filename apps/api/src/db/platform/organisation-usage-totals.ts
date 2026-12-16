import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { campModule } from '../camps/camps.ts';
import { organisations } from '../organisations/organisations.ts';

// A platform table: hourly aggregated storage bytes and active Camp modules per Organisation for the
// operator console, without any personal data.
export const organisationUsageTotals = p.snakeCase.table(
  'organisation_usage_totals',
  {
    organisationId: p
      .uuid()
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    activeModules: campModule()
      .array()
      .notNull()
      .default(sql`'{}'`),
    storedFileBytes: p.bigint({ mode: 'number' }).notNull().default(0),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.primaryKey({ name: 'organisation_usage_totals_pkey', columns: [table.organisationId] }),
    p.check('organisation_usage_totals_stored_file_bytes', sql`${table.storedFileBytes} >= 0`),
  ],
);
