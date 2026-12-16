import { sql } from 'drizzle-orm';
import * as p from 'drizzle-orm/pg-core';

import {
  GENERATED_PDF_ACTOR_KINDS,
  GENERATED_PDF_JOB_STATUSES,
  type GeneratedPdfJobKind,
} from '@repo/schema/documents';

import { files } from '../files/files.ts';
import { id } from '../helpers/ids.ts';
import { organisationId, organisationPolicy } from '../helpers/organisation.ts';

export const generatedPdfJobStatus = p.pgEnum('generated_pdf_job_status', GENERATED_PDF_JOB_STATUSES);
export const generatedPdfActorKind = p.pgEnum('generated_pdf_actor_kind', GENERATED_PDF_ACTOR_KINDS);

// Shared short-lived async PDF generation job (E11 generated documents, E15 printouts, E16 Camp letter batches).
// Files are stored encrypted via FileService, accessible strictly until expiresAt (1h) and swept by housekeeping.
export const generatedPdfJobs = p.snakeCase.table.withRLS(
  'generated_pdf_jobs',
  {
    id: id(),
    organisationId: organisationId(),
    kind: p.text().$type<GeneratedPdfJobKind>().notNull(),
    campId: p.uuid(),
    turnusId: p.uuid(),
    participantId: p.uuid(),
    params: p
      .jsonb()
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: generatedPdfJobStatus().notNull().default('pending'),
    fileId: p.uuid().references(() => files.id, { onDelete: 'set null' }),
    requestedByActorKind: generatedPdfActorKind().notNull(),
    requestedByActorId: p.text().notNull(),
    createdAt: p.timestamp({ withTimezone: true }).notNull(),
    completedAt: p.timestamp({ withTimezone: true }),
    expiresAt: p.timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    p.index('generated_pdf_jobs_status_expires_at_idx').on(table.status, table.expiresAt),
    p.index('generated_pdf_jobs_participant_id_idx').on(table.participantId),
    organisationPolicy(),
  ],
);
