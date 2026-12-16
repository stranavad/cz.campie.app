import { z } from 'zod';

import { answerValueSchema } from '@repo/schema/form-engine';
import { addDays, calendarDateSchema, pragueDateOf } from '@repo/schema/shared';

import { healthFormDefinitionShape } from '../health-form/health-form-definition.ts';
import { HEALTH_ATTACHMENT_CONTENT_TYPES, healthMedicationSchema } from '../health-sections/health-sections.ts';

// Stored row states in `health_records`; absence of a row means 'not_done'.
export const HEALTH_RECORD_ROW_STATUSES = ['in_progress', 'filled'] as const;

export type HealthRecordRowStatus = (typeof HEALTH_RECORD_ROW_STATUSES)[number];

export const HEALTH_RECORD_STATUSES = ['not_done', ...HEALTH_RECORD_ROW_STATUSES] as const;

export type HealthRecordStatus = (typeof HEALTH_RECORD_STATUSES)[number];

export const HEALTH_RECORD_SOURCES = ['digital', 'paper'] as const;

export type HealthRecordSource = (typeof HEALTH_RECORD_SOURCES)[number];

export const HEALTH_RECORD_LOCK_REASONS = ['turnus_started', 'paper'] as const;

export type HealthRecordLockReason = (typeof HEALTH_RECORD_LOCK_REASONS)[number];

export const HEALTH_ATTACHMENT_LABEL_MAX = 200;

export const HEALTH_RECORD_ERROR_CODES = [
  'health_record_guardian_only',
  'health_record_locked',
  'health_record_conflict',
  'health_record_invalid',
  'health_record_attachments_disabled',
  'health_record_attachments_limit',
  'health_record_not_filled',
] as const;

export type HealthRecordErrorCode = (typeof HEALTH_RECORD_ERROR_CODES)[number];

const healthAnswersSchema = z.record(z.string().max(100), answerValueSchema);

export const healthRecordAttachmentSchema = z.object({
  id: z.uuid(),
  fileName: z.string(),
  contentType: z.enum(HEALTH_ATTACHMENT_CONTENT_TYPES),
  size: z.number().int().min(0),
  label: z.string().nullable(),
  uploadedAt: z.iso.datetime(),
});

export type HealthRecordAttachment = z.infer<typeof healthRecordAttachmentSchema>;

export const guardianParticipantHealthRecordSchema = z.object({
  participantId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  status: z.enum(HEALTH_RECORD_STATUSES),
  source: z.enum(HEALTH_RECORD_SOURCES).nullable(),
  // Optimistic concurrency version: 0 before the first save, incremented on every save.
  version: z.number().int().min(0),
  formVersionId: z.uuid(),
  formVersion: z.number().int().min(1),
  definition: healthFormDefinitionShape,
  answers: healthAnswersSchema,
  medications: z.array(healthMedicationSchema.extend({ purpose: z.string().nullable() })),
  attachments: z.array(healthRecordAttachmentSchema),
  completedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  locked: z.boolean(),
  lockReason: z.enum(HEALTH_RECORD_LOCK_REASONS).nullable(),
});

export type GuardianParticipantHealthRecord = z.infer<typeof guardianParticipantHealthRecordSchema>;

export const guardianHealthRecordsSchema = z.object({
  registrationId: z.uuid(),
  campName: z.string(),
  contactEmail: z.string(),
  contactPhone: z.string().nullable(),
  turnusStartDate: calendarDateSchema,
  completeByDate: calendarDateSchema.nullable(),
  turnusStarted: z.boolean(),
  participants: z.array(guardianParticipantHealthRecordSchema),
});

export type GuardianHealthRecords = z.infer<typeof guardianHealthRecordsSchema>;

export const guardianHealthRecordDetailSchema = z.object({
  registrationId: z.uuid(),
  campName: z.string(),
  contactEmail: z.string(),
  contactPhone: z.string().nullable(),
  turnusStartDate: calendarDateSchema,
  completeByDate: calendarDateSchema.nullable(),
  turnusStarted: z.boolean(),
  record: guardianParticipantHealthRecordSchema,
});

export type GuardianHealthRecordDetail = z.infer<typeof guardianHealthRecordDetailSchema>;

export const uploadedHealthRecordAttachmentSchema = z.object({
  attachment: healthRecordAttachmentSchema,
  // Returned so a client whose record was lazily created on first upload keeps its concurrency version in sync.
  version: z.number().int().min(1),
  status: z.enum(HEALTH_RECORD_ROW_STATUSES),
});

export type UploadedHealthRecordAttachment = z.infer<typeof uploadedHealthRecordAttachmentSchema>;

/**
 * Tell whether Guardian edits to a Health record are locked because the Turnus has started (at or after
 * Turnus.startDate 00:00 Europe/Prague).
 * @param turnusStartDate YYYY-MM-DD in Europe/Prague
 * @param now the current instant
 */
export function isHealthRecordTurnusLocked(turnusStartDate: string, now: Date): boolean {
  return pragueDateOf(now) >= turnusStartDate;
}

/**
 * Compute the soft recommended completion date for a Turnus's Health records.
 * @param turnusStartDate YYYY-MM-DD in Europe/Prague
 * @param completeByDaysBeforeStart days before Turnus start, or null for no soft deadline
 */
export function healthRecordCompleteByDate(
  turnusStartDate: string,
  completeByDaysBeforeStart: number | null,
): string | null {
  return completeByDaysBeforeStart === null ? null : addDays(turnusStartDate, -completeByDaysBeforeStart);
}
