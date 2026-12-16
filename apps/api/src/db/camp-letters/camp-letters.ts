import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import { CAMP_LETTER_STATUSES, CAMP_LETTER_WRITER_KINDS } from '@repo/schema/camp-letters';

import { turnusy } from '../camps/turnusy.ts';
import { files } from '../files/files.ts';
import { encrypted } from '../helpers/encrypted.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';
import { participants } from '../registrations/participants.ts';
import { campLetterShareLinks } from './camp-letter-share-links.ts';

export const campLetterStatus = p.pgEnum('camp_letter_status', CAMP_LETTER_STATUSES);
export const campLetterWriterKind = p.pgEnum('camp_letter_writer_kind', CAMP_LETTER_WRITER_KINDS);

// Encrypted online Camp letter (Táborová pošta) scheduled for one calendar day of a Turnus.
export const campLetters = p.snakeCase.table.withRLS(
  'camp_letters',
  {
    id: id(),
    organisationId: organisationId(),
    turnusId: p.uuid().notNull(),
    participantId: p.uuid().notNull(),
    targetDeliveryDate: p.date({ mode: 'string' }).notNull(),
    status: campLetterStatus().notNull().default('pending'),
    writerKind: campLetterWriterKind().notNull(),
    // Lowercased email stored for admin moderation visibility and portal login scoping; never printed.
    writerEmail: p.text().notNull(),
    shareLinkId: p.uuid(),
    // SHA-256 hex hash of the httpOnly per-writer cookie token for share-link writers.
    shareWriterTokenHash: p.text(),
    // Encrypted JSON payload sealing { recipientTitle, body, senderName }.
    encryptedPayload: encrypted().notNull(),
    // Encrypted photo stored via FileService; always removed via FileService.remove() before or on cleanup.
    photoFileId: p.uuid().references(() => files.id, { onDelete: 'set null' }),
    printedAt: p.timestamp({ withTimezone: true }),
    printedByAdminId: p.uuid(),
    // Generated PDF job id of the batch that first marked this letter printed, used to group batches for re-print.
    printBatchId: p.uuid(),
    declinedAt: p.timestamp({ withTimezone: true }),
    declinedByAdminId: p.uuid(),
    encryptedDeclineReason: encrypted(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    updatedAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.foreignKey({
      name: 'camp_letters_turnusy_fkey',
      columns: [table.organisationId, table.turnusId],
      foreignColumns: [turnusy.organisationId, turnusy.id],
    }),
    p
      .foreignKey({
        name: 'camp_letters_participants_fkey',
        columns: [table.organisationId, table.participantId],
        foreignColumns: [participants.organisationId, participants.id],
      })
      .onDelete('cascade'),
    p
      .foreignKey({
        name: 'camp_letters_share_links_fkey',
        columns: [table.organisationId, table.shareLinkId],
        foreignColumns: [campLetterShareLinks.organisationId, campLetterShareLinks.id],
      })
      .onDelete('cascade'),
    p.index('camp_letters_participant_id_target_delivery_date_idx').on(table.participantId, table.targetDeliveryDate),
    p
      .index('camp_letters_turnus_id_status_target_delivery_date_idx')
      .on(table.turnusId, table.status, table.targetDeliveryDate),
    p.index('camp_letters_share_link_id_idx').on(table.shareLinkId),
    p.index('camp_letters_turnus_id_print_batch_id_idx').on(table.turnusId, table.printBatchId),
    p.check(
      'camp_letters_share_link_consistency',
      sql`(${table.writerKind} = 'share_link') = (${table.shareLinkId} IS NOT NULL) AND (${table.writerKind} = 'share_link') = (${table.shareWriterTokenHash} IS NOT NULL)`,
    ),
    organisationPolicy(),
  ],
);
