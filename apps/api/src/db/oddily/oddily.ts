import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { turnusy } from '../camps/turnusy.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';

export const oddily = p.snakeCase.table.withRLS(
  'oddily',
  {
    id: id(),
    organisationId: organisationId(),
    turnusId: p.uuid().notNull(),
    name: p.text().notNull(),
    position: p.integer().notNull(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('oddily_organisation_id_id_key').on(table.organisationId, table.id),
    p.unique('oddily_organisation_id_turnus_id_id_key').on(table.organisationId, table.turnusId, table.id),
    p
      .foreignKey({
        name: 'oddily_turnusy_fkey',
        columns: [table.organisationId, table.turnusId],
        foreignColumns: [turnusy.organisationId, turnusy.id],
      })
      .onDelete('cascade'),
    p.index('oddily_turnus_id_position_idx').on(table.turnusId, table.position),
    p.check('oddily_name_length', sql`char_length(${table.name}) BETWEEN 1 AND 100`),
    p.check('oddily_position', sql`${table.position} >= 0`),
    organisationPolicy(),
  ],
);
