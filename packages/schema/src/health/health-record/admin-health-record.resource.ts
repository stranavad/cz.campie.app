import { z } from 'zod';

import { adminUploadSchema, UPLOAD_STATUSES } from '@repo/schema/documents';
import { fileLinkSchema } from '@repo/schema/files';
import { answerValueSchema } from '@repo/schema/form-engine';
import { calendarDateSchema } from '@repo/schema/shared';

import { healthFormDefinitionShape } from '../health-form/health-form-definition.ts';
import { healthMedicationSchema } from '../health-sections/health-sections.ts';
import { healthRecordTriageFlagsSchema } from './health-record-triage.ts';
import {
  HEALTH_RECORD_ROW_STATUSES,
  HEALTH_RECORD_SOURCES,
  HEALTH_RECORD_STATUSES,
  healthRecordAttachmentSchema,
} from './health-record.resource.ts';

const healthAnswersSchema = z.record(z.string().max(100), answerValueSchema);

export const HEALTH_DOCUMENT_SUMMARY_STATUSES = ['missing', ...UPLOAD_STATUSES, 'cleared'] as const;

export type HealthDocumentSummaryStatus = (typeof HEALTH_DOCUMENT_SUMMARY_STATUSES)[number];

export const REOPEN_HEALTH_RECORD_NOTE_MAX = 1000;

export const clinicalGuardianContactSchema = z.object({
  name: z.string(),
  phone: z.string().nullable(),
});

export type ClinicalGuardianContact = z.infer<typeof clinicalGuardianContactSchema>;

export const turnusHealthDocumentSummarySchema = z.object({
  documentTypeId: z.uuid(),
  name: z.string(),
  dueDate: calendarDateSchema.nullable(),
  status: z.enum(HEALTH_DOCUMENT_SUMMARY_STATUSES),
  onPaper: z.boolean(),
});

export type TurnusHealthDocumentSummary = z.infer<typeof turnusHealthDocumentSummarySchema>;

export const turnusHealthRecordItemSchema = z.object({
  participantId: z.uuid(),
  registrationId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  birthDate: calendarDateSchema.nullable(),
  ageOnStart: z.number().int().nullable(),
  oddil: z.string().nullable(),
  birthNumber: z.string().nullable(),
  insurer: z.string().nullable(),
  guardians: z.array(clinicalGuardianContactSchema),
  status: z.enum(HEALTH_RECORD_STATUSES),
  source: z.enum(HEALTH_RECORD_SOURCES).nullable(),
  completedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  flags: healthRecordTriageFlagsSchema,
  healthDocuments: z.array(turnusHealthDocumentSummarySchema),
});

export type TurnusHealthRecordItem = z.infer<typeof turnusHealthRecordItemSchema>;

export const turnusHealthRecordsSchema = z.object({
  turnus: z.object({
    id: z.uuid(),
    campId: z.uuid(),
    campName: z.string(),
    name: z.string(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
  }),
  healthRecordEnabled: z.boolean(),
  campHealthLogEnabled: z.boolean(),
  healthIncidentSharedEmailEnabled: z.boolean(),
  healthRecordPublished: z.boolean(),
  completeByDate: calendarDateSchema.nullable(),
  turnusStarted: z.boolean(),
  healthDocumentTypes: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      dueDate: calendarDateSchema.nullable(),
    }),
  ),
  participants: z.array(turnusHealthRecordItemSchema),
});

export type TurnusHealthRecords = z.infer<typeof turnusHealthRecordsSchema>;

export const adminHealthRecordAttachmentSchema = healthRecordAttachmentSchema.extend({
  download: fileLinkSchema,
});

export type AdminHealthRecordAttachment = z.infer<typeof adminHealthRecordAttachmentSchema>;

export const adminHealthDocumentRequirementSchema = z.object({
  documentTypeId: z.uuid(),
  name: z.string(),
  dueDate: calendarDateSchema.nullable(),
  uploads: z.array(adminUploadSchema),
});

export type AdminHealthDocumentRequirement = z.infer<typeof adminHealthDocumentRequirementSchema>;

export const adminHealthRecordDataSchema = z.object({
  status: z.enum(HEALTH_RECORD_STATUSES),
  source: z.enum(HEALTH_RECORD_SOURCES).nullable(),
  version: z.number().int().min(0),
  formVersionId: z.uuid(),
  formVersion: z.number().int().min(1),
  definition: healthFormDefinitionShape,
  answers: healthAnswersSchema,
  medications: z.array(healthMedicationSchema.extend({ purpose: z.string().nullable() })),
  attachments: z.array(adminHealthRecordAttachmentSchema),
  completedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
  flags: healthRecordTriageFlagsSchema,
});

export type AdminHealthRecordData = z.infer<typeof adminHealthRecordDataSchema>;

export const registrationHealthAnswerSchema = z.object({
  key: z.string(),
  label: z.string().nullable(),
  labelKey: z.string().nullable(),
  value: answerValueSchema,
});

export type RegistrationHealthAnswer = z.infer<typeof registrationHealthAnswerSchema>;

export const adminParticipantHealthRecordDetailSchema = z.object({
  participant: z.object({
    id: z.uuid(),
    registrationId: z.uuid(),
    firstName: z.string(),
    lastName: z.string(),
    birthDate: calendarDateSchema.nullable(),
    ageOnStart: z.number().int().nullable(),
    status: z.enum(['registered', 'cancelled']),
    oddil: z.string().nullable(),
    birthNumber: z.string().nullable(),
    insurer: z.string().nullable(),
    guardians: z.array(clinicalGuardianContactSchema),
  }),
  turnus: z.object({
    id: z.uuid(),
    campId: z.uuid(),
    campName: z.string(),
    name: z.string(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
  }),
  healthRecordEnabled: z.boolean(),
  campHealthLogEnabled: z.boolean(),
  healthRecordPublished: z.boolean(),
  completeByDate: calendarDateSchema.nullable(),
  turnusStarted: z.boolean(),
  // Null when the Camp has not published any Health record form version yet.
  record: adminHealthRecordDataSchema.nullable(),
  registrationHealthNote: z.string().nullable(),
  registrationHealthAnswers: z.array(registrationHealthAnswerSchema),
  healthDocuments: z.array(adminHealthDocumentRequirementSchema),
  reopenEmailEnabled: z.boolean(),
});

export type AdminParticipantHealthRecordDetail = z.infer<typeof adminParticipantHealthRecordDetailSchema>;

export const adminUploadedHealthRecordAttachmentSchema = z.object({
  attachment: adminHealthRecordAttachmentSchema,
  version: z.number().int().min(1),
  status: z.enum(HEALTH_RECORD_ROW_STATUSES),
});

export type AdminUploadedHealthRecordAttachment = z.infer<typeof adminUploadedHealthRecordAttachmentSchema>;
