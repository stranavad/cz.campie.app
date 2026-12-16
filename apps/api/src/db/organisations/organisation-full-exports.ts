import * as p from 'drizzle-orm/pg-core';

import { ORGANISATION_FULL_EXPORT_STATUSES } from '@repo/schema/organisations';

import { files } from '../files/files.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { organisations } from './organisations.ts';

export const organisationFullExportStatus = p.pgEnum(
  'organisation_full_export_status',
  ORGANISATION_FULL_EXPORT_STATUSES,
);

// Owner's full Organisation export archive; short-lived encrypted ZIP deleted by hourly housekeeping once expiresAt passes.
export const organisationFullExports = p.snakeCase.table.withRLS(
  'organisation_full_exports',
  {
    id: id(),
    organisationId: organisationId().references(() => organisations.id, { onDelete: 'cascade' }),
    requestedByAdminId: p.uuid().notNull(),
    status: organisationFullExportStatus().notNull().default('pending'),
    fileId: p.uuid().references(() => files.id, { onDelete: 'set null' }),
    sizeBytes: p.bigint({ mode: 'number' }),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    completedAt: p.timestamp({ withTimezone: true }),
    expiresAt: p.timestamp({ withTimezone: true }),
  },
  (table) => [
    p.index('organisation_full_exports_organisation_id_created_at_idx').on(table.organisationId, table.createdAt),
    p.index('organisation_full_exports_status_expires_at_idx').on(table.status, table.expiresAt),
    organisationPolicy(),
  ],
);
