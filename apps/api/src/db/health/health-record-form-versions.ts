import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import type { HealthFormDefinition } from '@repo/schema/health';

import { admins } from '../admins/admins.ts';
import { camps } from '../camps/camps.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';

export const healthRecordFormVersions = p.snakeCase.table.withRLS(
  'health_record_form_versions',
  {
    id: id(),
    organisationId: organisationId(),
    campId: p.uuid().notNull(),
    version: p.integer().notNull(),
    definition: p.jsonb().$type<HealthFormDefinition>().notNull(),
    publishedAt: p.timestamp({ withTimezone: true }).notNull(),
    publishedBy: p.uuid().references(() => admins.id, { onDelete: 'set null' }),
  },
  (table) => [
    p.unique('health_record_form_versions_organisation_id_id_key').on(table.organisationId, table.id),
    p.unique('health_record_form_versions_camp_id_version_key').on(table.campId, table.version),
    p
      .foreignKey({
        name: 'health_record_form_versions_camps_fkey',
        columns: [table.organisationId, table.campId],
        foreignColumns: [camps.organisationId, camps.id],
      })
      .onDelete('cascade'),
    p.check('health_record_form_versions_version', sql`${table.version} >= 1`),
    organisationPolicy(),
  ],
);
