import * as p from 'drizzle-orm/pg-core';

import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { healthRecords } from './health-records.ts';

// Medical attachment linked to a Participant's Health record; the stored file is deleted via FileService.
export const healthRecordAttachments = p.snakeCase.table.withRLS(
  'health_record_attachments',
  {
    id: id(),
    organisationId: organisationId(),
    healthRecordId: p.uuid().notNull(),
    fileId: p.uuid().notNull(),
    encryptedLabel: encrypted(),
    uploadedAt: p.timestamp({ withTimezone: true }).notNull(),
    uploadedByActor: p.text().notNull(),
  },
  (table) => [
    p
      .foreignKey({
        name: 'health_record_attachments_health_records_fkey',
        columns: [table.organisationId, table.healthRecordId],
        foreignColumns: [healthRecords.organisationId, healthRecords.id],
      })
      .onDelete('cascade'),
    p.index('health_record_attachments_health_record_id_idx').on(table.healthRecordId),
    organisationPolicy(),
  ],
);
