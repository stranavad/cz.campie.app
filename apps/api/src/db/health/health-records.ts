import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { HEALTH_RECORD_ROW_STATUSES, HEALTH_RECORD_SOURCES } from '@repo/schema/health';

import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';
import { healthRecordFormVersions } from './health-record-form-versions.ts';

export const healthRecordStatus = p.pgEnum('health_record_status', HEALTH_RECORD_ROW_STATUSES);
export const healthRecordSource = p.pgEnum('health_record_source', HEALTH_RECORD_SOURCES);

// Absence of a row means the Participant's Health record is 'not_done'; created lazily on first save or upload.
export const healthRecords = p.snakeCase.table.withRLS(
  'health_records',
  {
    id: id(),
    organisationId: organisationId(),
    participantId: p.uuid().notNull(),
    formVersionId: p.uuid().notNull(),
    status: healthRecordStatus().notNull(),
    source: healthRecordSource().notNull(),
    version: p.integer().notNull().default(1),
    encryptedPayload: encrypted().notNull(),
    encryptedReopenNote: encrypted(),
    completedAt: p.timestamp({ withTimezone: true }),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('health_records_organisation_id_id_key').on(table.organisationId, table.id),
    p.unique('health_records_participant_id_key').on(table.participantId),
    p
      .foreignKey({
        name: 'health_records_participants_fkey',
        columns: [table.organisationId, table.participantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p.foreignKey({
      name: 'health_records_health_record_form_versions_fkey',
      columns: [table.organisationId, table.formVersionId],
      foreignColumns: [healthRecordFormVersions.organisationId, healthRecordFormVersions.id],
    }),
    p.check('health_records_version', sql`${table.version} >= 1`),
    organisationPolicy(),
  ],
);
