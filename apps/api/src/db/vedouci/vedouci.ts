import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { camps } from '../camps/camps.ts';
import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';

export const vedouci = p.snakeCase.table.withRLS(
  'vedouci',
  {
    id: id(),
    organisationId: organisationId(),
    campId: p.uuid().notNull(),
    firstName: p.text().notNull(),
    lastName: p.text().notNull(),
    role: p.text(),
    birthDate: p.date({ mode: 'string' }),
    encryptedBirthNumber: encrypted(),
    address: p.text(),
    email: p.text(),
    phone: p.text(),
    bankAccount: p.text(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('vedouci_organisation_id_id_key').on(table.organisationId, table.id),
    p
      .foreignKey({
        name: 'vedouci_camps_fkey',
        columns: [table.organisationId, table.campId],
        foreignColumns: [camps.organisationId, camps.id],
      })
      .onDelete('cascade'),
    p.index('vedouci_camp_id_last_name_idx').on(table.campId, table.lastName, table.firstName),
    p.check('vedouci_first_name_length', sql`char_length(${table.firstName}) BETWEEN 1 AND 100`),
    p.check('vedouci_last_name_length', sql`char_length(${table.lastName}) BETWEEN 1 AND 100`),
    organisationPolicy(),
  ],
);
