import * as p from 'drizzle-orm/pg-core';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { turnusy } from './turnusy.ts';

// Records every Post-Turnus cleanup run so Owners can see what categories were cleared, when and by whom.
export const turnusCleanups = p.snakeCase.table.withRLS(
  'turnus_cleanups',
  {
    id: id(),
    organisationId: organisationId(),
    turnusId: p.uuid().notNull(),
    categories: p.text().array().notNull(),
    clearedByAdminId: p.uuid().notNull(),
    clearedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p
      .foreignKey({
        name: 'turnus_cleanups_turnusy_fkey',
        columns: [table.organisationId, table.turnusId],
        foreignColumns: [turnusy.organisationId, turnusy.id],
      })
      .onDelete('cascade'),
    p.index('turnus_cleanups_turnus_id_cleared_at_idx').on(table.turnusId, table.clearedAt),
    organisationPolicy(),
  ],
);
