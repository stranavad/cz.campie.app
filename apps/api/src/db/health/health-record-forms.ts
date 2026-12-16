import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { DEFAULT_COMPLETE_BY_DAYS_BEFORE_START, type HealthFormDefinition } from '@repo/schema/health';

import { camps } from '../camps/camps.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';

// A Camp's draft Health record configuration; a Camp without a row starts from Domino's default preset.
export const healthRecordForms = p.snakeCase.table.withRLS(
  'health_record_forms',
  {
    organisationId: organisationId(),
    campId: p.uuid().notNull(),
    completeByDaysBeforeStart: p.integer().default(DEFAULT_COMPLETE_BY_DAYS_BEFORE_START),
    draft: p.jsonb().$type<HealthFormDefinition>().notNull(),
  },
  (table) => [
    p.primaryKey({ name: 'health_record_forms_pkey', columns: [table.organisationId, table.campId] }),
    p
      .foreignKey({
        name: 'health_record_forms_camps_fkey',
        columns: [table.organisationId, table.campId],
        foreignColumns: [camps.organisationId, camps.id],
      })
      .onDelete('cascade'),
    p.check(
      'health_record_forms_complete_by_days_before_start',
      sql`${table.completeByDaysBeforeStart} IS NULL OR (${table.completeByDaysBeforeStart} >= 0 AND ${table.completeByDaysBeforeStart} <= 365)`,
    ),
    organisationPolicy(),
  ],
);
