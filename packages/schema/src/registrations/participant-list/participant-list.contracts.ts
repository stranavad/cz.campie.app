import { z } from 'zod';

import { PAYMENT_STATUSES } from '@repo/schema/pricing';
import { calendarDateSchema, defineEndpoint } from '@repo/schema/shared';

import { INVOICE_STATES } from '../invoice-request/invoice-request.resource.ts';
import { PARTICIPANT_STATUSES } from '../registration/participant-status.ts';

// The Turnus an admin looks at, remembered per admin and Organisation, and the Turnusy to switch between.
// A viewing choice, not a business state.
// Filter value matching Registered Participants without an assigned Oddíl.
export const UNASSIGNED_ODDIL_FILTER = 'unassigned' as const;

export const participantOddilSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export type ParticipantOddil = z.infer<typeof participantOddilSchema>;

export const selectedTurnusSchema = z.object({
  turnusId: z.uuid().nullable(),
  turnusy: z.array(
    z.object({
      id: z.uuid(),
      campId: z.uuid(),
      campName: z.string(),
      name: z.string(),
      startDate: calendarDateSchema,
      hasHealthFeatures: z.boolean(),
      hasHealthRecords: z.boolean(),
      hasCampHealthLog: z.boolean(),
      hasOddily: z.boolean(),
      hasVedouci: z.boolean(),
      hasCampLetters: z.boolean(),
      oddily: z.array(participantOddilSchema),
    }),
  ),
  // True when at least one Camp of the Organisation has healthRecord/campHealthLog enabled or a health-flagged
  // Document type, so sidebar navigation shows Zdravotník without needing Camp settings permission.
  hasHealthFeatures: z.boolean(),
  // True when at least one Camp of the Organisation has the Oddíly module enabled, so sidebar navigation
  // shows Oddíly without needing Camp settings permission.
  hasOddily: z.boolean(),
  // True when at least one Camp of the Organisation has the Vedoucí module enabled, so sidebar navigation
  // shows Vedoucí without needing Camp settings permission.
  hasVedouci: z.boolean(),
  // True when at least one Camp of the Organisation has the Táborová pošta module enabled, so sidebar
  // navigation shows Pošta without needing Camp settings permission.
  hasCampLetters: z.boolean(),
});

export type SelectedTurnus = z.infer<typeof selectedTurnusSchema>;

// The admin's Selected Turnus and the Organisation's Turnusy, newest start first; Registrations read.
export const getSelectedTurnusEndpoint = defineEndpoint({
  method: 'GET',
  path: '/selected-turnus',
  response: selectedTurnusSchema,
});

export const setSelectedTurnusBodySchema = z.object({ turnusId: z.uuid() });

export type SetSelectedTurnusBody = z.infer<typeof setSelectedTurnusBodySchema>;

// Remembers the admin's Selected Turnus in this Organisation; Registrations read.
export const setSelectedTurnusEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/selected-turnus',
  body: setSelectedTurnusBodySchema,
  response: selectedTurnusSchema,
});

export const participantListParamsSchema = z.object({ turnusId: z.uuid() });

export type ParticipantListParams = z.infer<typeof participantListParamsSchema>;

const flag = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional();

// The list's invoice filter: no Invoice request, one still to invoice, one invoiced, or one whose company
// still owes part of its share.
export const INVOICE_FILTERS = ['none', ...INVOICE_STATES, 'company_open'] as const;

export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];

export const participantListQuerySchema = z.object({
  // Child or guardian name, email or Variable symbol, in any case and with or without diacritics.
  search: z.string().trim().max(100).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  overdue: flag,
  unverifiedClaimedDiscount: flag,
  // From the child's checklist: a Consent not signed, a requirement nothing or a returned document was
  // handed in for, answers owed to fields added later.
  unsignedConsent: flag,
  missingDocument: flag,
  missingAnswers: flag,
  invoice: z.enum(INVOICE_FILTERS).optional(),
  oddilId: z.union([z.uuid(), z.literal(UNASSIGNED_ODDIL_FILTER)]).optional(),
});

export type ParticipantListQuery = z.output<typeof participantListQuerySchema>;

// A child's documents at a glance: every requirement approved or done (`complete`), one waiting for review
// (`to_review`), or one with nothing handed in or only a returned document (`missing`), which outweighs a
// review.
export const DOCUMENTS_STATUSES = ['complete', 'to_review', 'missing'] as const;

export type DocumentsStatus = (typeof DOCUMENTS_STATUSES)[number];

export const participantRowSchema = z.object({
  participantId: z.uuid(),
  registrationId: z.uuid(),
  // When the Registration was submitted.
  submittedAt: z.iso.datetime(),
  firstName: z.string(),
  lastName: z.string(),
  ageOnStart: z.number().int(),
  guardianName: z.string(),
  guardianEmail: z.string(),
  // The mail provider reported an address of a guardian of the Registration undeliverable.
  emailUndeliverable: z.boolean(),
  variableSymbol: z.string(),
  paymentStatus: z.enum(PAYMENT_STATUSES),
  amountDue: z.object({ amount: z.number().int(), dueDate: calendarDateSchema.nullable() }),
  overdue: z.boolean(),
  status: z.enum(PARTICIPANT_STATUSES),
  // A Claimed discount that needs the camp's verification was answered for this child.
  unverifiedClaimedDiscount: z.boolean(),
  // The Camp's Consents the child has answered, against all of them; a Withdrawn one is the guardians'
  // answer, so it counts as signed, as on the checklist. Null while the Camp has Consents off, and for a
  // Cancelled child, who has no checklist.
  consents: z.object({ signed: z.number().int(), required: z.number().int() }).nullable(),
  // Null while the Camp has documents off, and for a Cancelled child.
  documents: z.enum(DOCUMENTS_STATUSES).nullable(),
  missingAnswers: z.boolean(),
  // The Registration's Invoice request: its state and what the company has left to pay; null without one.
  invoice: z.object({ state: z.enum(INVOICE_STATES), companyBalance: z.number().int() }).nullable(),
  // Assigned Oddíl when the Camp has the Oddíly module enabled and the child is Registered; null otherwise.
  oddil: participantOddilSchema.nullable(),
});

export type ParticipantRow = z.infer<typeof participantRowSchema>;

// One row per Participant of a Turnus, by surname, filtered and searched; Registrations read. No health data.
export const listParticipantsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/participants',
  params: participantListParamsSchema,
  query: participantListQuerySchema,
  response: z.array(participantRowSchema),
});
