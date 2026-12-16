import { z } from 'zod';

import { fileLinkSchema } from '@repo/schema/files';
import { answerValueSchema } from '@repo/schema/form-engine';
import { defineEndpoint } from '@repo/schema/shared';

import {
  guardianHealthRecordDetailSchema,
  guardianHealthRecordsSchema,
  guardianParticipantHealthRecordSchema,
  HEALTH_ATTACHMENT_LABEL_MAX,
  uploadedHealthRecordAttachmentSchema,
} from './health-record.resource.ts';

const healthAnswersSchema = z.record(z.string().max(100), answerValueSchema);

// Raw wire shape for medication rows so checkHealthAnswers reports consistent per-field errors instead of
// dropping incomplete rows or failing with generic Zod messages.
const healthMedicationPayloadSchema = z.object({
  name: z.string(),
  dosage: z.string(),
  purpose: z.string().nullable().optional(),
  selfAdminister: z.boolean(),
});

// High safety cap to bound payloads while still letting checkHealthAnswers report health_medications_too_many
// above HEALTH_MEDICATION_MAX_COUNT (20).
const MAX_MEDICATION_PAYLOAD_ROWS = 100;

export const guardianHealthRecordsParamsSchema = z.object({
  registrationId: z.uuid(),
});

export type GuardianHealthRecordsParams = z.infer<typeof guardianHealthRecordsParamsSchema>;

export const guardianHealthRecordParamsSchema = z.object({
  registrationId: z.uuid(),
  participantId: z.uuid(),
});

export type GuardianHealthRecordParams = z.infer<typeof guardianHealthRecordParamsSchema>;

export const guardianHealthAttachmentParamsSchema = z.object({
  registrationId: z.uuid(),
  participantId: z.uuid(),
  attachmentId: z.uuid(),
});

export type GuardianHealthAttachmentParams = z.infer<typeof guardianHealthAttachmentParamsSchema>;

export const saveGuardianHealthRecordBodySchema = z.object({
  version: z.number().int().min(0),
  answers: healthAnswersSchema,
  medications: z.array(healthMedicationPayloadSchema).max(MAX_MEDICATION_PAYLOAD_ROWS).default([]),
});

export type SaveGuardianHealthRecordBody = z.input<typeof saveGuardianHealthRecordBodySchema>;

export const completeGuardianHealthRecordBodySchema = z.object({
  version: z.number().int().min(0),
  // When provided, saves these answers and medications atomically while completing; when omitted, validates
  // and completes the currently saved draft.
  answers: healthAnswersSchema.optional(),
  medications: z.array(healthMedicationPayloadSchema).max(MAX_MEDICATION_PAYLOAD_ROWS).optional(),
});

export type CompleteGuardianHealthRecordBody = z.input<typeof completeGuardianHealthRecordBodySchema>;

export const uploadHealthRecordAttachmentBodySchema = z.object({
  label: z
    .string()
    .trim()
    .max(HEALTH_ATTACHMENT_LABEL_MAX)
    .transform((value) => (value === '' ? null : value))
    .optional(),
});

export type UploadHealthRecordAttachmentBody = z.input<typeof uploadHealthRecordAttachmentBodySchema>;

// All Registered Participants' Health records of a guardian's Registration, strictly for registration_guardians.
export const listGuardianHealthRecordsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/portal/registrations/:registrationId/health-records',
  params: guardianHealthRecordsParamsSchema,
  response: guardianHealthRecordsSchema,
});

// One Registered Participant's Health record, strictly for registration_guardians. Never creates a row on GET.
export const getGuardianHealthRecordEndpoint = defineEndpoint({
  method: 'GET',
  path: '/portal/registrations/:registrationId/participants/:participantId/health-record',
  params: guardianHealthRecordParamsSchema,
  response: guardianHealthRecordDetailSchema,
});

// Save a draft (in_progress) or update an already-filled digital Health record before Turnus.startDate 00:00
// Europe/Prague, with optimistic concurrency on `version`.
export const saveGuardianHealthRecordEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/portal/registrations/:registrationId/participants/:participantId/health-record',
  params: guardianHealthRecordParamsSchema,
  body: saveGuardianHealthRecordBodySchema,
  response: guardianParticipantHealthRecordSchema,
});

// Validate all required fields and medications and mark the Health record filled, before Turnus.startDate 00:00
// Europe/Prague.
export const completeGuardianHealthRecordEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/registrations/:registrationId/participants/:participantId/health-record/complete',
  params: guardianHealthRecordParamsSchema,
  body: completeGuardianHealthRecordBodySchema,
  response: guardianParticipantHealthRecordSchema,
  status: 200,
});

// Upload an encrypted medical attachment (PDF, JPG, PNG, WebP, max 10 MiB, max 10 per Participant) with an
// optional short description in the multipart body.
export const uploadHealthRecordAttachmentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/registrations/:registrationId/participants/:participantId/health-record/attachments',
  params: guardianHealthRecordParamsSchema,
  body: uploadHealthRecordAttachmentBodySchema,
  upload: true,
  response: uploadedHealthRecordAttachmentSchema,
});

// Short-lived download link for a Participant's medical attachment; stays available after lock.
export const downloadHealthRecordAttachmentEndpoint = defineEndpoint({
  method: 'GET',
  path: '/portal/registrations/:registrationId/participants/:participantId/health-record/attachments/:attachmentId/download',
  params: guardianHealthAttachmentParamsSchema,
  response: fileLinkSchema,
});

// Delete a medical attachment and its encrypted stored file object before Turnus.startDate 00:00 Europe/Prague.
export const removeHealthRecordAttachmentEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/portal/registrations/:registrationId/participants/:participantId/health-record/attachments/:attachmentId',
  params: guardianHealthAttachmentParamsSchema,
});
