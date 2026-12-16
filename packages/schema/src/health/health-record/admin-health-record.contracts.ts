import { z } from 'zod';

import { answerValueSchema } from '@repo/schema/form-engine';
import { defineEndpoint } from '@repo/schema/shared';

import {
  adminParticipantHealthRecordDetailSchema,
  adminUploadedHealthRecordAttachmentSchema,
  REOPEN_HEALTH_RECORD_NOTE_MAX,
  turnusHealthRecordsSchema,
} from './admin-health-record.resource.ts';
import { uploadHealthRecordAttachmentBodySchema } from './health-record.contracts.ts';
import { HEALTH_RECORD_ROW_STATUSES } from './health-record.resource.ts';

const healthAnswersSchema = z.record(z.string().max(100), answerValueSchema);

const healthMedicationPayloadSchema = z.object({
  name: z.string(),
  dosage: z.string(),
  purpose: z.string().nullable().optional(),
  selfAdminister: z.boolean(),
});

const MAX_MEDICATION_PAYLOAD_ROWS = 100;

export const turnusHealthRecordsParamsSchema = z.object({
  turnusId: z.uuid(),
});

export type TurnusHealthRecordsParams = z.infer<typeof turnusHealthRecordsParamsSchema>;

export const adminParticipantHealthRecordParamsSchema = z.object({
  participantId: z.uuid(),
});

export type AdminParticipantHealthRecordParams = z.infer<typeof adminParticipantHealthRecordParamsSchema>;

export const adminHealthAttachmentParamsSchema = z.object({
  participantId: z.uuid(),
  attachmentId: z.uuid(),
});

export type AdminHealthAttachmentParams = z.infer<typeof adminHealthAttachmentParamsSchema>;

export const saveAdminHealthRecordBodySchema = z.object({
  version: z.number().int().min(0),
  // Optional target status: 'in_progress' or 'filled'. When omitted, keeps current status (or 'in_progress' if new).
  status: z.enum(HEALTH_RECORD_ROW_STATUSES).optional(),
  answers: healthAnswersSchema,
  medications: z.array(healthMedicationPayloadSchema).max(MAX_MEDICATION_PAYLOAD_ROWS).default([]),
});

export type SaveAdminHealthRecordBody = z.input<typeof saveAdminHealthRecordBodySchema>;

export const markHealthRecordOnPaperBodySchema = z
  .object({
    version: z.number().int().min(0).optional(),
  })
  .default({});

export type MarkHealthRecordOnPaperBody = z.input<typeof markHealthRecordOnPaperBodySchema>;

export const reopenHealthRecordBodySchema = z
  .object({
    version: z.number().int().min(0).optional(),
    note: z
      .string()
      .trim()
      .max(REOPEN_HEALTH_RECORD_NOTE_MAX)
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
  })
  .default({});

export type ReopenHealthRecordBody = z.input<typeof reopenHealthRecordBodySchema>;

// Turnus clinical list for /platform/zdravotnik; Health read (works without Registrations read).
// Writes health_record.list_view on every request.
export const listTurnusHealthRecordsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/health-records',
  params: turnusHealthRecordsParamsSchema,
  response: turnusHealthRecordsSchema,
});

// One Participant's full clinical detail, decrypted Health record, attachments (5-min links),
// registration healthNote and health-flagged E8 documents; Health read. Writes health_record.view on every request.
export const getAdminParticipantHealthRecordEndpoint = defineEndpoint({
  method: 'GET',
  path: '/participants/:participantId/health-record',
  params: adminParticipantHealthRecordParamsSchema,
  response: adminParticipantHealthRecordDetailSchema,
});

// Create, fill or directly edit a Participant's Health record (including editing a Filled record on/after
// Turnus.startDate without reopening or emailing); Health write.
export const saveAdminHealthRecordEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/participants/:participantId/health-record',
  params: adminParticipantHealthRecordParamsSchema,
  body: saveAdminHealthRecordBodySchema,
  response: adminParticipantHealthRecordDetailSchema,
});

// Mark a Participant's Health record as handed in on paper (status = 'filled', source = 'paper'),
// locking Guardian online edits until reopened; Health write.
export const markHealthRecordOnPaperEndpoint = defineEndpoint({
  method: 'POST',
  path: '/participants/:participantId/health-record/on-paper',
  params: adminParticipantHealthRecordParamsSchema,
  body: markHealthRecordOnPaperBodySchema,
  response: adminParticipantHealthRecordDetailSchema,
  status: 200,
});

// Reopen a Filled Health record (digital or paper) back to in_progress with source = 'digital', preserving
// answers and enqueueing the Camp's health_record_reopened email to both Guardians; Health write.
export const reopenHealthRecordEndpoint = defineEndpoint({
  method: 'POST',
  path: '/participants/:participantId/health-record/reopen',
  params: adminParticipantHealthRecordParamsSchema,
  body: reopenHealthRecordBodySchema,
  response: adminParticipantHealthRecordDetailSchema,
  status: 200,
});

// Upload an encrypted medical attachment on a Participant's Health record as an admin; Health write.
export const uploadAdminHealthRecordAttachmentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/participants/:participantId/health-record/attachments',
  params: adminParticipantHealthRecordParamsSchema,
  body: uploadHealthRecordAttachmentBodySchema,
  upload: true,
  response: adminUploadedHealthRecordAttachmentSchema,
});

// Delete a medical attachment and its encrypted stored file object as an admin; Health write.
export const removeAdminHealthRecordAttachmentEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/participants/:participantId/health-record/attachments/:attachmentId',
  params: adminHealthAttachmentParamsSchema,
});
