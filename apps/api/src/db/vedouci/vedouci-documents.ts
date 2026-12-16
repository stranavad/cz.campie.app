import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { files } from '../files/files.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { vedouci } from './vedouci.ts';

// Encrypted Leader document; deleting the row always removes the stored object through FileService.
export const vedouciDocuments = p.snakeCase.table.withRLS(
  'vedouci_documents',
  {
    id: id(),
    organisationId: organisationId(),
    vedouciId: p.uuid().notNull(),
    name: p.text().notNull(),
    fileId: p
      .uuid()
      .notNull()
      .references(() => files.id, { onDelete: 'restrict' }),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.index('vedouci_documents_vedouci_id_created_at_idx').on(table.vedouciId, table.createdAt),
    p
      .foreignKey({
        name: 'vedouci_documents_vedouci_fkey',
        columns: [table.organisationId, table.vedouciId],
        foreignColumns: [vedouci.organisationId, vedouci.id],
      })
      .onDelete('cascade'),
    p.check('vedouci_documents_name_length', sql`char_length(${table.name}) BETWEEN 1 AND 200`),
    organisationPolicy(),
  ],
);
