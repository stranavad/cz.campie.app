import { z } from 'zod';

import { calendarDateSchema, czkSchema, defineEndpoint, multilineText } from '@repo/schema/shared';

import { CONFIRMATION_DOCUMENT_KINDS, generatedPdfJobSchema } from '../pdf-job/pdf-job.contracts.ts';

export const MAX_ATTENDANCE_CONFIRMATION_NOTE_LENGTH = 500;

export const CONFIRMATION_ERROR_CODES = [
  'participant_cancelled',
  'registration_confirmation_disabled',
  'registration_confirmation_unpaid',
  'registration_confirmation_zero_share',
  'attendance_confirmation_not_issued',
  'attendance_confirmation_email_disabled',
  'attendance_confirmation_date_order',
] as const;

export type ConfirmationErrorCode = (typeof CONFIRMATION_ERROR_CODES)[number];

// Admin-issued Potvrzení o účasti stored 1:1 on a Participant; freely editable overrides for dates,
// optional amount (null omits the amount line, e.g. 100% company invoice) and optional note.
export const attendanceConfirmationSchema = z.object({
  id: z.uuid(),
  participantId: z.uuid(),
  fromDate: calendarDateSchema,
  toDate: calendarDateSchema,
  amountCzk: z.number().int().min(0).nullable(),
  note: z.string().nullable(),
  issuedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type AttendanceConfirmation = z.infer<typeof attendanceConfirmationSchema>;

// Compact view exposed to guardians in the portal once an admin issues Potvrzení o účasti.
export const guardianAttendanceConfirmationSchema = attendanceConfirmationSchema.pick({
  fromDate: true,
  toDate: true,
  amountCzk: true,
  issuedAt: true,
  updatedAt: true,
});

export type GuardianAttendanceConfirmation = z.infer<typeof guardianAttendanceConfirmationSchema>;

export const participantConfirmationParamsSchema = z.object({
  participantId: z.uuid(),
});

export type ParticipantConfirmationParams = z.infer<typeof participantConfirmationParamsSchema>;

export const upsertAttendanceConfirmationBodySchema = z
  .object({
    fromDate: calendarDateSchema,
    toDate: calendarDateSchema,
    amountCzk: czkSchema.nullable(),
    note: z.union([
      z.null(),
      multilineText(MAX_ATTENDANCE_CONFIRMATION_NOTE_LENGTH).transform((text) => (text === '' ? null : text)),
    ]),
  })
  .refine(({ fromDate, toDate }) => fromDate <= toDate, {
    message: 'attendance_confirmation_date_order',
    path: ['toDate'],
  });

export type UpsertAttendanceConfirmationBody = z.infer<typeof upsertAttendanceConfirmationBodySchema>;

export const turnusAttendanceConfirmationsParamsSchema = z.object({
  turnusId: z.uuid(),
});

export type TurnusAttendanceConfirmationsParams = z.infer<typeof turnusAttendanceConfirmationsParamsSchema>;

export const turnusAttendanceConfirmationParticipantSchema = z.object({
  participantId: z.uuid(),
  registrationId: z.uuid(),
  variableSymbol: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  calculatedGuardianShareCzk: z.number().int().min(0),
  guardianPaidInFull: z.boolean(),
  invoicedAmountCzk: z.number().int().min(0).nullable(),
  companyName: z.string().nullable(),
  confirmation: attendanceConfirmationSchema.nullable(),
});

export type TurnusAttendanceConfirmationParticipant = z.infer<typeof turnusAttendanceConfirmationParticipantSchema>;

export const turnusAttendanceConfirmationsSchema = z.object({
  turnus: z.object({
    id: z.uuid(),
    name: z.string(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
  }),
  participants: z.array(turnusAttendanceConfirmationParticipantSchema),
});

export type TurnusAttendanceConfirmations = z.infer<typeof turnusAttendanceConfirmationsSchema>;

export const bulkIssueAttendanceConfirmationsBodySchema = z.object({
  participantIds: z.array(z.uuid()).min(1).max(500),
  // Defaults to false so bulk runs never silently clobber hand-edited confirmations (e.g. shortened stay).
  overwrite: z.boolean().default(false),
});

export type BulkIssueAttendanceConfirmationsBody = z.infer<typeof bulkIssueAttendanceConfirmationsBodySchema>;

export const bulkIssueAttendanceConfirmationsResponseSchema = z.object({
  issued: z.number().int().min(0),
  confirmations: z.array(attendanceConfirmationSchema),
});

export type BulkIssueAttendanceConfirmationsResponse = z.infer<typeof bulkIssueAttendanceConfirmationsResponseSchema>;

export const adminConfirmationPdfParamsSchema = z.object({
  participantId: z.uuid(),
  kind: z.enum(CONFIRMATION_DOCUMENT_KINDS),
});

export type AdminConfirmationPdfParams = z.infer<typeof adminConfirmationPdfParamsSchema>;

export const guardianConfirmationPdfParamsSchema = z.object({
  registrationId: z.uuid(),
  participantId: z.uuid(),
  kind: z.enum(CONFIRMATION_DOCUMENT_KINDS),
});

export type GuardianConfirmationPdfParams = z.infer<typeof guardianConfirmationPdfParamsSchema>;

// Issues or edits Potvrzení o účasti for a Registered Participant; Registrations write; audited.
export const upsertAttendanceConfirmationEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/participants/:participantId/attendance-confirmation',
  params: participantConfirmationParamsSchema,
  body: upsertAttendanceConfirmationBodySchema,
  response: attendanceConfirmationSchema,
});

// Revokes an issued Potvrzení o účasti so it is hidden from the guardian again; Registrations write; audited.
export const deleteAttendanceConfirmationEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/participants/:participantId/attendance-confirmation',
  params: participantConfirmationParamsSchema,
});

// Enqueues background emails attaching the Participant's Potvrzení o účasti PDF to both legal guardians;
// Registrations write; audited.
export const emailAttendanceConfirmationEndpoint = defineEndpoint({
  method: 'POST',
  path: '/participants/:participantId/attendance-confirmation/email',
  params: participantConfirmationParamsSchema,
  status: 204,
});

// Lists active Registered Participants of a Turnus with calculated Guardian shares and current Potvrzení o účasti
// status for bulk issuance; Registrations read.
export const listTurnusAttendanceConfirmationsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/attendance-confirmations',
  params: turnusAttendanceConfirmationsParamsSchema,
  response: turnusAttendanceConfirmationsSchema,
});

// Bulk-issues Potvrzení o účasti with full Turnus dates and calculated Guardian shares for every selected active
// Registered Participant of the Turnus, skipping Cancelled and unselected ones; Registrations write; audited.
export const bulkIssueAttendanceConfirmationsEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/attendance-confirmations/bulk',
  params: turnusAttendanceConfirmationsParamsSchema,
  body: bulkIssueAttendanceConfirmationsBodySchema,
  response: bulkIssueAttendanceConfirmationsResponseSchema,
  status: 200,
});

// Enqueues a short-lived async PDF job for Potvrzení o přihlášení or Potvrzení o účasti on behalf of an admin;
// Registrations read; audited.
export const requestAdminConfirmationPdfEndpoint = defineEndpoint({
  method: 'POST',
  path: '/participants/:participantId/confirmations/:kind',
  params: adminConfirmationPdfParamsSchema,
  response: generatedPdfJobSchema,
});

// Enqueues a short-lived async PDF job for Potvrzení o přihlášení or Potvrzení o účasti for a guardian's
// Registered child; audited.
export const requestGuardianConfirmationPdfEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/registrations/:registrationId/participants/:participantId/confirmations/:kind',
  params: guardianConfirmationPdfParamsSchema,
  response: generatedPdfJobSchema,
});
