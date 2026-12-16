import * as p from 'drizzle-orm/pg-core';

import { VEDOUCI_EXPORT_STATUSES } from '@repo/schema/vedouci';

import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';

export const vedouciExportStatus = p.pgEnum('vedouci_export_status', VEDOUCI_EXPORT_STATUSES);

// An asynchronous Excel export of Vedoucí started by an admin. No foreign keys: the admin is a platform
// identity, the Camp or Turnus may be deleted later, and the stored file is removed through FileService.
export const vedouciExports = p.snakeCase.table.withRLS(
  'vedouci_exports',
  {
    id: id(),
    organisationId: organisationId(),
    adminId: p.uuid().notNull(),
    campId: p.uuid().notNull(),
    turnusId: p.uuid(),
    includeBirthNumber: p.boolean().notNull().default(false),
    status: vedouciExportStatus().notNull().default('pending'),
    fileId: p.uuid(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [p.index('vedouci_exports_status_created_at_idx').on(table.status, table.createdAt), organisationPolicy()],
);
