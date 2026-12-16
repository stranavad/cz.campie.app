import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { admins } from '../admins/admins.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';

// Admin-issued Potvrzení o účasti parameters stored 1:1 per Participant; the PDF is rendered asynchronously
// from these parameters through generated_pdf_jobs whenever requested or emailed.
export const attendanceConfirmations = p.snakeCase.table.withRLS(
  'attendance_confirmations',
  {
    id: id(),
    organisationId: organisationId(),
    participantId: p.uuid().notNull(),
    fromDate: p.date({ mode: 'string' }).notNull(),
    toDate: p.date({ mode: 'string' }).notNull(),
    // Null omits the amount line on the PDF (e.g. when 100% was invoiced to a company).
    amountCzk: p.integer(),
    note: p.text(),
    issuedAt: p.timestamp({ withTimezone: true }).notNull(),
    issuedByAdminId: p.uuid().references(() => admins.id, { onDelete: 'set null' }),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.unique('attendance_confirmations_participant_id_key').on(table.participantId),
    p
      .foreignKey({
        name: 'attendance_confirmations_participants_fkey',
        columns: [table.organisationId, table.participantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p.check('attendance_confirmations_dates', sql`${table.fromDate} <= ${table.toDate}`),
    p.check('attendance_confirmations_amount', sql`${table.amountCzk} is null or ${table.amountCzk} >= 0`),
    organisationPolicy(),
  ],
);
