import { z } from 'zod';

import { fileLinkSchema } from '@repo/schema/files';
import { defineEndpoint } from '@repo/schema/shared';

import { GENERATED_DOCUMENT_TEMPLATES } from '../document-type/document-timing.ts';

// Lifecycle of an asynchronous generated PDF job. Access to the file cuts off strictly at `expiresAt` (1h).
export const GENERATED_PDF_JOB_STATUSES = ['pending', 'ready', 'failed', 'expired'] as const;

export type GeneratedPdfJobStatus = (typeof GENERATED_PDF_JOB_STATUSES)[number];

export const GENERATED_PDF_ACTOR_KINDS = ['admin', 'guardian'] as const;

export type GeneratedPdfActorKind = (typeof GENERATED_PDF_ACTOR_KINDS)[number];

// Confirmation PDFs rendered per Participant through the shared async PDF job pipeline.
export const CONFIRMATION_DOCUMENT_KINDS = ['registration_confirmation', 'attendance_confirmation'] as const;

export type ConfirmationDocumentKind = (typeof CONFIRMATION_DOCUMENT_KINDS)[number];

// Non-clinical operational printouts rendered per Turnus through the shared async PDF job pipeline.
export const OPERATIONAL_PRINTOUT_KINDS = [
  'nastupni_listina',
  'nesouhlasy',
  'oddily_overview',
  'karta_oddilu',
] as const;

export type OperationalPrintoutKind = (typeof OPERATIONAL_PRINTOUT_KINDS)[number];

// Clinical printouts gated on Health: read and audited as health_printout.create.
export const CLINICAL_PRINTOUT_KINDS = [
  'health_summary_medic',
  'health_summary_oddily',
  'medication_schedule',
  'health_log',
  'tick_departure_slip',
] as const;

export type ClinicalPrintoutKind = (typeof CLINICAL_PRINTOUT_KINDS)[number];

// Staff printouts gated on Health: read or Vedoucí: read.
export const STAFF_PRINTOUT_KINDS = ['bezinfekcnost_vedoucich'] as const;

export type StaffPrintoutKind = (typeof STAFF_PRINTOUT_KINDS)[number];

// Turnus-scoped printouts listed on the Tisk screen (excludes the per-Participant Tick departure slip).
export const TURNUS_PRINTOUT_KINDS = [
  ...OPERATIONAL_PRINTOUT_KINDS,
  'health_summary_medic',
  'health_summary_oddily',
  'medication_schedule',
  'health_log',
  ...STAFF_PRINTOUT_KINDS,
] as const;

export type TurnusPrintoutKind = (typeof TURNUS_PRINTOUT_KINDS)[number];

// Camp letter printouts (batch print and 2-sample duplex alignment test sheet) gated on Registrations: read.
export const CAMP_LETTER_PDF_JOB_KINDS = ['camp_letters_batch', 'camp_letters_test_sheet'] as const;

export type CampLetterPdfJobKind = (typeof CAMP_LETTER_PDF_JOB_KINDS)[number];

// Known async PDF job kinds (extended by E15 printouts and E16 Camp letter batches).
export const GENERATED_PDF_JOB_KINDS = [
  ...GENERATED_DOCUMENT_TEMPLATES,
  ...CONFIRMATION_DOCUMENT_KINDS,
  ...OPERATIONAL_PRINTOUT_KINDS,
  ...CLINICAL_PRINTOUT_KINDS,
  ...STAFF_PRINTOUT_KINDS,
  ...CAMP_LETTER_PDF_JOB_KINDS,
] as const;

export type GeneratedPdfJobKind = (typeof GENERATED_PDF_JOB_KINDS)[number];

// `generated_documents_disabled`: the Camp has not enabled the generatedDocuments module.
export const GENERATED_DOCUMENT_ERROR_CODES = ['generated_documents_disabled'] as const;

export type GeneratedDocumentErrorCode = (typeof GENERATED_DOCUMENT_ERROR_CODES)[number];

export const generatedPdfJobSchema = z.object({
  id: z.uuid(),
  kind: z.enum(GENERATED_PDF_JOB_KINDS),
  status: z.enum(GENERATED_PDF_JOB_STATUSES),
  expiresAt: z.iso.datetime(),
  // 5-minute signed download link, strictly present only when status is ready and now < expiresAt.
  file: fileLinkSchema.nullable(),
});

export type GeneratedPdfJob = z.infer<typeof generatedPdfJobSchema>;

export const adminPdfJobParamsSchema = z.object({ jobId: z.uuid() });

export type AdminPdfJobParams = z.infer<typeof adminPdfJobParamsSchema>;

export const adminGeneratedDocumentParamsSchema = z.object({
  participantId: z.uuid(),
  template: z.enum(GENERATED_DOCUMENT_TEMPLATES),
});

export type AdminGeneratedDocumentParams = z.infer<typeof adminGeneratedDocumentParamsSchema>;

export const guardianPdfJobParamsSchema = z.object({
  registrationId: z.uuid(),
  jobId: z.uuid(),
});

export type GuardianPdfJobParams = z.infer<typeof guardianPdfJobParamsSchema>;

export const guardianGeneratedDocumentParamsSchema = z.object({
  registrationId: z.uuid(),
  participantId: z.uuid(),
  template: z.enum(GENERATED_DOCUMENT_TEMPLATES),
});

export type GuardianGeneratedDocumentParams = z.infer<typeof guardianGeneratedDocumentParamsSchema>;

// Enqueues a short-lived async PDF job for a Registered Participant (Posudek or Bezinfekčnost);
// Registrations read or Health read; audited.
export const requestAdminGeneratedDocumentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/participants/:participantId/generated-documents/:template',
  params: adminGeneratedDocumentParamsSchema,
  response: generatedPdfJobSchema,
});

// Polls an admin's own PDF job (reusable across E11, E15 and E16); returns a 5-minute signed download link
// strictly while now < expiresAt. Any Organisation member may poll their own job.
export const getAdminPdfJobEndpoint = defineEndpoint({
  method: 'GET',
  path: '/pdf-jobs/:jobId',
  params: adminPdfJobParamsSchema,
  response: generatedPdfJobSchema,
});

// Enqueues a short-lived async PDF job for a Registered child of the guardian's Registration when the Camp's
// generatedDocuments module is enabled; audited.
export const requestGuardianGeneratedDocumentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/registrations/:registrationId/participants/:participantId/generated-documents/:template',
  params: guardianGeneratedDocumentParamsSchema,
  response: generatedPdfJobSchema,
});

// Polls a guardian's Registration's PDF job; returns a 5-minute signed download link strictly while
// now < expiresAt.
export const getGuardianPdfJobEndpoint = defineEndpoint({
  method: 'GET',
  path: '/portal/registrations/:registrationId/pdf-jobs/:jobId',
  params: guardianPdfJobParamsSchema,
  response: generatedPdfJobSchema,
});
