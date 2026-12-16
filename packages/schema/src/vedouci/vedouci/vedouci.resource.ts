import { z } from 'zod';

import { FILE_CONTENT_TYPES, MAX_FILE_BYTES } from '@repo/schema/files';
import { calendarDateSchema } from '@repo/schema/shared';

import { VYPIS_COMPLIANCE_STATES, VYPIS_STATUSES } from '../vypis/vypis-validity.ts';

export const MAX_VEDOUCI_NAME_LENGTH = 100;
export const MAX_VEDOUCI_ROLE_LENGTH = 100;
export const MAX_VEDOUCI_BIRTH_NUMBER_LENGTH = 50;
export const MAX_VEDOUCI_ADDRESS_LENGTH = 300;
export const MAX_VEDOUCI_EMAIL_LENGTH = 200;
export const MAX_VEDOUCI_PHONE_LENGTH = 40;
export const MAX_VEDOUCI_BANK_ACCOUNT_LENGTH = 50;
export const MAX_VEDOUCI_DOCUMENT_NAME_LENGTH = 200;

export const VEDOUCI_FILE_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;

export const MAX_VEDOUCI_FILE_BYTES = MAX_FILE_BYTES;

export const VEDOUCI_ERROR_CODES = [
  'vedouci_turnus_mismatch',
  'vedouci_vypis_issue_date_required',
  'vedouci_vypis_issue_date_not_allowed',
  'vedouci_vypis_issue_date_in_future',
  'vedouci_vypis_carryover_unavailable',
  'vedouci_vypis_scan_missing',
] as const;

export type VedouciErrorCode = (typeof VEDOUCI_ERROR_CODES)[number];

const MIN_BIRTH_YEAR = 1900;
const MAX_BIRTH_YEAR = 2099;

// A staff member's birth date: any real calendar date from 1900 onwards (calendarDateSchema starts at 2000).
export const vedouciBirthDateSchema = z.iso.date().refine((value) => {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    year >= MIN_BIRTH_YEAR &&
    year <= MAX_BIRTH_YEAR &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}, 'date_invalid');

export const vedouciParamsSchema = z.object({ vedouciId: z.uuid() });

export type VedouciParams = z.infer<typeof vedouciParamsSchema>;

export const vedouciTurnusParamsSchema = z.object({
  vedouciId: z.uuid(),
  turnusId: z.uuid(),
});

export type VedouciTurnusParams = z.infer<typeof vedouciTurnusParamsSchema>;

export const vedouciDocumentParamsSchema = z.object({
  vedouciId: z.uuid(),
  documentId: z.uuid(),
});

export type VedouciDocumentParams = z.infer<typeof vedouciDocumentParamsSchema>;

export const vedouciCampTurnusSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
});

export type VedouciCampTurnus = z.infer<typeof vedouciCampTurnusSchema>;

export const vedouciVypisCheckerSchema = z.object({
  id: z.uuid(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
});

export type VedouciVypisChecker = z.infer<typeof vedouciVypisCheckerSchema>;

export const vedouciVypisFileSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  contentType: z.enum(FILE_CONTENT_TYPES),
  size: z.number().int(),
});

export type VedouciVypisFile = z.infer<typeof vedouciVypisFileSchema>;

export const vedouciTurnusAssignmentSchema = z.object({
  id: z.uuid(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  turnusStartDate: calendarDateSchema,
  turnusEndDate: calendarDateSchema,
  oddil: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  vypisStatus: z.enum(VYPIS_STATUSES),
  vypisCompliance: z.enum(VYPIS_COMPLIANCE_STATES),
  vypisIssueDate: calendarDateSchema.nullable(),
  vypisCheckedAt: z.iso.datetime().nullable(),
  vypisCheckedBy: vedouciVypisCheckerSchema.nullable(),
  vypisFile: vedouciVypisFileSchema.nullable(),
});

export type VedouciTurnusAssignment = z.infer<typeof vedouciTurnusAssignmentSchema>;

export const vedouciDocumentSchema = z.object({
  id: z.uuid(),
  vedouciId: z.uuid(),
  name: z.string(),
  fileId: z.uuid(),
  contentType: z.enum(FILE_CONTENT_TYPES),
  size: z.number().int(),
  createdAt: z.iso.datetime(),
});

export type VedouciDocument = z.infer<typeof vedouciDocumentSchema>;

// Roster item: omits decrypted birthNumber so listing the roster never exposes sensitive RČ values.
export const vedouciListItemSchema = z.object({
  id: z.uuid(),
  campId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.string().nullable(),
  birthDate: vedouciBirthDateSchema.nullable(),
  hasBirthNumber: z.boolean(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  documentCount: z.number().int().min(0),
  turnusAssignments: z.array(vedouciTurnusAssignmentSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type VedouciListItem = z.infer<typeof vedouciListItemSchema>;

export const vedouciRosterSchema = z.object({
  campId: z.uuid(),
  turnusy: z.array(vedouciCampTurnusSchema),
  vedouci: z.array(vedouciListItemSchema),
});

export type VedouciRoster = z.infer<typeof vedouciRosterSchema>;

// Full detail including decrypted birthNumber (audited when non-null) and Leader documents.
export const vedouciDetailSchema = z.object({
  id: z.uuid(),
  campId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.string().nullable(),
  birthDate: vedouciBirthDateSchema.nullable(),
  birthNumber: z.string().nullable(),
  address: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  bankAccount: z.string().nullable(),
  turnusAssignments: z.array(vedouciTurnusAssignmentSchema),
  documents: z.array(vedouciDocumentSchema),
  campTurnusy: z.array(vedouciCampTurnusSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type VedouciDetail = z.infer<typeof vedouciDetailSchema>;
