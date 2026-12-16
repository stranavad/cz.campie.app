import { z } from 'zod';

import { fileLinkSchema } from '@repo/schema/files';
import { calendarDateSchema, defineEndpoint } from '@repo/schema/shared';

import { DOCUMENT_SUBMISSION_MODES, GENERATED_DOCUMENT_TEMPLATES } from '../document-type/document-timing.ts';

// A handed-in document: waiting for review, approved, or returned with a note to hand in again.
export const UPLOAD_STATUSES = ['pending', 'approved', 'returned'] as const;

export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

// Display states of a handed-in document in DTOs: review states plus 'cleared' once Post-Turnus cleanup
// removes its stored file. Never accepted as a review/upload input.
export const UPLOAD_DISPLAY_STATUSES = [...UPLOAD_STATUSES, 'cleared'] as const;

export type UploadDisplayStatus = (typeof UPLOAD_DISPLAY_STATUSES)[number];

export const guardianUploadSchema = z.object({
  id: z.uuid(),
  status: z.enum(UPLOAD_DISPLAY_STATUSES),
  // Why it was returned.
  note: z.string().nullable(),
  uploadedAt: z.iso.datetime(),
  // What was handed in, to open for a few minutes; null when handed in on paper.
  file: fileLinkSchema.nullable(),
});

export type GuardianUpload = z.infer<typeof guardianUploadSchema>;

export const guardianDocumentsParamsSchema = z.object({ registrationId: z.uuid() });

export type GuardianDocumentsParams = z.infer<typeof guardianDocumentsParamsSchema>;

// What a guardian's Registration has of the Camp's Document types: the downloads for its Turnus, the
// requirements, and per Registered child what was handed in for each, newest first. Empty while the
// Documents module is off.
export const guardianDocumentsSchema = z.object({
  // Whether the Camp's generatedDocuments module is enabled (controls 1-click pre-filled PDF buttons).
  generatedDocumentsEnabled: z.boolean(),
  downloads: z.array(z.object({ id: z.uuid(), name: z.string(), description: z.string(), file: fileLinkSchema })),
  requirements: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      description: z.string(),
      dueDate: calendarDateSchema.nullable(),
      blankForm: fileLinkSchema.nullable(),
      generatedTemplate: z.enum(GENERATED_DOCUMENT_TEMPLATES).nullable(),
      submissionMode: z.enum(DOCUMENT_SUBMISSION_MODES),
      openDaysBeforeStart: z.number().int().nullable(),
      // Prague date when online uploads open for `days_before_start`; null otherwise.
      opensOn: calendarDateSchema.nullable(),
      // Whether online upload is currently accepted for this requirement.
      uploadOpen: z.boolean(),
    }),
  ),
  participants: z.array(
    z.object({
      id: z.uuid(),
      firstName: z.string(),
      lastName: z.string(),
      // By requirement id; a requirement nothing was handed in for is missing.
      uploads: z.record(z.uuid(), z.array(guardianUploadSchema)),
    }),
  ),
});

export type GuardianDocuments = z.infer<typeof guardianDocumentsSchema>;

export const listGuardianDocumentsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/portal/registrations/:registrationId/documents',
  params: guardianDocumentsParamsSchema,
  response: guardianDocumentsSchema,
});

export const uploadDocumentParamsSchema = z.object({
  registrationId: z.uuid(),
  participantId: z.uuid(),
  documentTypeId: z.uuid(),
});

export type UploadDocumentParams = z.infer<typeof uploadDocumentParamsSchema>;

// `document_upload_not_needed`: the requirement's newest document waits for review or was approved; only a
// returned one is handed in again. `document_upload_not_pending`: the document to replace was reviewed
// meanwhile. `document_upload_paper_only`: handed in on paper at departure, online uploads refused.
// `document_upload_not_open_yet`: uploads have not opened yet (`days_before_start` window).
export const UPLOAD_ERROR_CODES = [
  'document_upload_not_needed',
  'document_upload_not_pending',
  'document_upload_paper_only',
  'document_upload_not_open_yet',
] as const;

export type UploadErrorCode = (typeof UPLOAD_ERROR_CODES)[number];

// Hands in a PDF, JPG or PNG for a child's requirement, stored encrypted and Pending; a rejected file
// answers with a FileErrorCode. Guardians and access emails of the Registration; audited.
export const uploadDocumentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/registrations/:registrationId/participants/:participantId/documents/:documentTypeId',
  params: uploadDocumentParamsSchema,
  upload: true,
  response: guardianDocumentsSchema,
});

export const replaceUploadParamsSchema = z.object({ registrationId: z.uuid(), uploadId: z.uuid() });

export type ReplaceUploadParams = z.infer<typeof replaceUploadParamsSchema>;

// Replaces the file of a document still waiting for review (a wrong photo); the old file is deleted. A
// rejected file answers with a FileErrorCode. Guardians and access emails of the Registration; audited.
export const replaceUploadEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/portal/registrations/:registrationId/uploads/:uploadId',
  params: replaceUploadParamsSchema,
  upload: true,
  response: guardianDocumentsSchema,
});
