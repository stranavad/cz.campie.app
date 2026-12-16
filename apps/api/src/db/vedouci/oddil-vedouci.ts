import * as p from 'drizzle-orm/pg-core';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { oddily } from '../oddily/oddily.ts';
import { vedouciTurnusy } from './vedouci-turnusy.ts';

// Assigns a Turnus-assigned Vedoucí to at most one Oddíl of that Turnus; multiple Vedoucí may lead one Oddíl.
export const oddilVedouci = p.snakeCase.table.withRLS(
  'oddil_vedouci',
  {
    id: id(),
    organisationId: organisationId(),
    turnusId: p.uuid().notNull(),
    oddilId: p.uuid().notNull(),
    vedouciId: p.uuid().notNull(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('oddil_vedouci_turnus_id_vedouci_id_key').on(table.turnusId, table.vedouciId),
    p.index('oddil_vedouci_oddil_id_idx').on(table.oddilId),
    p
      .foreignKey({
        name: 'oddil_vedouci_oddily_fkey',
        columns: [table.organisationId, table.turnusId, table.oddilId],
        foreignColumns: [oddily.organisationId, oddily.turnusId, oddily.id],
      })
      .onDelete('cascade'),
    p
      .foreignKey({
        name: 'oddil_vedouci_vedouci_turnusy_fkey',
        columns: [table.organisationId, table.vedouciId, table.turnusId],
        foreignColumns: [vedouciTurnusy.organisationId, vedouciTurnusy.vedouciId, vedouciTurnusy.turnusId],
      })
      .onDelete('cascade'),
    organisationPolicy(),
  ],
);
