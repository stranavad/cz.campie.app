import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { VYPIS_STATUSES } from '@repo/schema/vedouci';

import { turnusy } from '../camps/turnusy.ts';
import { files } from '../files/files.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { vedouci } from './vedouci.ts';

export const vypisStatus = p.pgEnum('vypis_status', VYPIS_STATUSES);

// Per-Turnus assignment and 2027 výpis z rejstříku trestů check. Each assignment owns its own encrypted
// scan object in `files`, always deleted through FileService rather than by database cascade.
export const vedouciTurnusy = p.snakeCase.table.withRLS(
  'vedouci_turnusy',
  {
    id: id(),
    organisationId: organisationId(),
    vedouciId: p.uuid().notNull(),
    turnusId: p.uuid().notNull(),
    vypisStatus: vypisStatus().notNull().default('missing'),
    vypisIssueDate: p.date({ mode: 'string' }),
    vypisCheckedAt: p.timestamp({ withTimezone: true }),
    vypisCheckedByAdminId: p.uuid(),
    vypisFileId: p.uuid().references(() => files.id, { onDelete: 'set null' }),
  },
  (table) => [
    p.unique('vedouci_turnusy_vedouci_id_turnus_id_key').on(table.vedouciId, table.turnusId),
    p
      .unique('vedouci_turnusy_organisation_id_vedouci_id_turnus_id_key')
      .on(table.organisationId, table.vedouciId, table.turnusId),
    p.index('vedouci_turnusy_turnus_id_idx').on(table.turnusId),
    p
      .foreignKey({
        name: 'vedouci_turnusy_vedouci_fkey',
        columns: [table.organisationId, table.vedouciId],
        foreignColumns: [vedouci.organisationId, vedouci.id],
      })
      .onDelete('cascade'),
    p
      .foreignKey({
        name: 'vedouci_turnusy_turnusy_fkey',
        columns: [table.organisationId, table.turnusId],
        foreignColumns: [turnusy.organisationId, turnusy.id],
      })
      .onDelete('cascade'),
    p.check(
      'vedouci_turnusy_vypis_issue_date',
      sql`${table.vypisStatus} <> 'verified' OR ${table.vypisIssueDate} IS NOT NULL`,
    ),
    organisationPolicy(),
  ],
);
