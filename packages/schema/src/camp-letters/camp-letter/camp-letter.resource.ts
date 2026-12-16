import { z } from 'zod';

import { fileLinkSchema } from '@repo/schema/files';
import { PARTICIPANT_STATUSES } from '@repo/schema/registrations';
import { calendarDateSchema, emailSchema, multilineText, requiredText } from '@repo/schema/shared';

export const CAMP_LETTER_STATUSES = ['pending', 'printed', 'declined'] as const;
export type CampLetterStatus = (typeof CAMP_LETTER_STATUSES)[number];

export const CAMP_LETTER_WRITER_KINDS = ['guardian', 'access_email', 'share_link'] as const;
export type CampLetterWriterKind = (typeof CAMP_LETTER_WRITER_KINDS)[number];

export const CAMP_LETTER_WINDOW_STATES = ['before', 'open', 'closed'] as const;
export type CampLetterWindowState = (typeof CAMP_LETTER_WINDOW_STATES)[number];

export const CAMP_LETTER_QUEUES = ['due_today', 'upcoming', 'printed', 'declined', 'zero_letters'] as const;
export type CampLetterQueue = (typeof CAMP_LETTER_QUEUES)[number];

export const CAMP_LETTER_PRINT_MODES = ['duplex_photos_only', 'single_no_photos', 'duplex_all', 'front_only'] as const;
export type CampLetterPrintMode = (typeof CAMP_LETTER_PRINT_MODES)[number];

export const CAMP_LETTER_DECLINE_REASON_MAX = 500;

// Maximum letters rendered in a single PDF batch to bound worker memory and Gotenberg payload size.
export const CAMP_LETTER_MAX_PRINT_BATCH_SIZE = 40;

export const CAMP_LETTER_WINDOW_DAYS_BEFORE_START = 14;
export const CAMP_LETTER_SAME_DAY_CUTOFF_HOUR = 12;

// Strict stationery bounds so every letter fits on 1x A5 landscape half-sheet without overflowing.
export const CAMP_LETTER_RECIPIENT_TITLE_MAX = 80;
export const CAMP_LETTER_BODY_MAX_CHARS = 1200;
export const CAMP_LETTER_BODY_MAX_LINE_BREAKS = 18;
export const CAMP_LETTER_SENDER_NAME_MAX = 60;

export const CAMP_LETTER_PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const CAMP_LETTER_MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const CAMP_LETTER_ERROR_CODES = [
  'camp_letters_disabled',
  'camp_letters_closed',
  'camp_letter_date_invalid',
  'camp_letter_daily_limit',
  'camp_letter_locked',
  'camp_letter_share_links_disabled',
  'camp_letter_guardian_only',
  'camp_letter_share_link_closed',
] as const;

export type CampLetterErrorCode = (typeof CAMP_LETTER_ERROR_CODES)[number];

export const ADMIN_CAMP_LETTER_ERROR_CODES = [
  'camp_letters_disabled',
  'camp_letter_print_empty',
  'camp_letter_not_pending',
  'camp_letter_not_declined',
  'camp_letter_cancelled_participant',
] as const;

export type AdminCampLetterErrorCode = (typeof ADMIN_CAMP_LETTER_ERROR_CODES)[number];

/**
 * Count line breaks in a letter body after normalising CRLF to LF.
 * @param text the letter body text
 */
export function countCampLetterLineBreaks(text: string): number {
  const normalized = text.replaceAll('\r\n', '\n');
  let count = 0;

  for (let index = 0; index < normalized.length; index++) {
    if (normalized.charCodeAt(index) === 10) {
      count += 1;
    }
  }

  return count;
}

export const campLetterRecipientTitleSchema = requiredText(CAMP_LETTER_RECIPIENT_TITLE_MAX);

export const campLetterBodySchema = multilineText(CAMP_LETTER_BODY_MAX_CHARS)
  .refine((value) => value.length > 0, 'camp_letter_body_required')
  .refine(
    (value) => countCampLetterLineBreaks(value) <= CAMP_LETTER_BODY_MAX_LINE_BREAKS,
    'camp_letter_body_too_many_lines',
  );

// Empty string means no sender display name on portal letters.
export const campLetterOptionalSenderNameSchema = z.union([
  z.literal('').transform(() => null),
  z.null(),
  requiredText(CAMP_LETTER_SENDER_NAME_MAX),
]);

export const campLetterRequiredSenderNameSchema = requiredText(CAMP_LETTER_SENDER_NAME_MAX);

export const campLetterPayloadSchema = z.object({
  recipientTitle: campLetterRecipientTitleSchema,
  body: campLetterBodySchema,
  senderName: campLetterOptionalSenderNameSchema,
});

export type CampLetterPayload = z.infer<typeof campLetterPayloadSchema>;

// One letter as its own writer sees it (never exposes decline reason or another writer's letters).
export const writerCampLetterSchema = z.object({
  id: z.uuid(),
  participantId: z.uuid(),
  targetDeliveryDate: calendarDateSchema,
  status: z.enum(CAMP_LETTER_STATUSES),
  recipientTitle: z.string(),
  body: z.string(),
  senderName: z.string().nullable(),
  photo: fileLinkSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  printedAt: z.iso.datetime().nullable(),
});

export type WriterCampLetter = z.infer<typeof writerCampLetterSchema>;

// Minimal summary of a pending share-link letter shown to legal Guardians so a leaked link can never lock
// the family out, without exposing private letter text or writer email.
export const shareLinkPendingLetterSchema = z.object({
  id: z.uuid(),
  participantId: z.uuid(),
  shareLinkId: z.uuid(),
  targetDeliveryDate: calendarDateSchema,
  status: z.literal('pending'),
  createdAt: z.iso.datetime(),
});

export type ShareLinkPendingLetter = z.infer<typeof shareLinkPendingLetterSchema>;

export const campLetterShareLinkSchema = z.object({
  id: z.uuid(),
  participantId: z.uuid(),
  createdByEmail: z.string(),
  createdAt: z.iso.datetime(),
  pendingLettersCount: z.number().int().nonnegative(),
});

export type CampLetterShareLink = z.infer<typeof campLetterShareLinkSchema>;

export const createdCampLetterShareLinkSchema = z.object({
  id: z.uuid(),
  participantId: z.uuid(),
  token: z.string(),
  createdAt: z.iso.datetime(),
});

export type CreatedCampLetterShareLink = z.infer<typeof createdCampLetterShareLinkSchema>;

export const portalCampLettersParticipantSchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  status: z.enum(PARTICIPANT_STATUSES),
  // Anonymous calendar dates that reached the daily limit across all writers.
  takenDates: z.array(calendarDateSchema),
  // Strictly the signed-in portal session's own letters (writer_kind in guardian/access_email).
  ownLetters: z.array(writerCampLetterSchema),
  // Populated for legal Guardians only: pending share-link letters that can be cancelled in one click.
  shareLinkPendingLetters: z.array(shareLinkPendingLetterSchema),
  // Populated for legal Guardians only: active (non-revoked) relative share links for this child.
  shareLinks: z.array(campLetterShareLinkSchema),
});

export type PortalCampLettersParticipant = z.infer<typeof portalCampLettersParticipantSchema>;

export const portalCampLettersSchema = z.object({
  registrationId: z.uuid(),
  camp: z.object({
    id: z.uuid(),
    name: z.string(),
    accentColour: z.string(),
    logoUrl: z.string().nullable(),
    campLettersEnabled: z.boolean(),
    shareLinksEnabled: z.boolean(),
  }),
  turnus: z.object({
    id: z.uuid(),
    name: z.string(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
    place: z.string(),
  }),
  windowState: z.enum(CAMP_LETTER_WINDOW_STATES),
  opensOn: calendarDateSchema,
  closesOn: calendarDateSchema,
  dailyLimit: z.number().int().positive(),
  isLegalGuardian: z.boolean(),
  participants: z.array(portalCampLettersParticipantSchema),
});

export type PortalCampLetters = z.infer<typeof portalCampLettersSchema>;

// Public relative share-link payload: strictly minimal, zero Registration finances/Consents/health data.
export const shareLinkCampLettersSchema = z.object({
  camp: z.object({
    name: z.string(),
    accentColour: z.string(),
    logoUrl: z.string().nullable(),
  }),
  turnus: z.object({
    name: z.string(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
  }),
  participant: z.object({
    firstName: z.string(),
  }),
  dailyLimit: z.number().int().positive(),
  takenDates: z.array(calendarDateSchema),
  // Strictly scoped to this share link + this browser's httpOnly per-writer cookie.
  ownLetters: z.array(writerCampLetterSchema),
});

export type ShareLinkCampLetters = z.infer<typeof shareLinkCampLettersSchema>;

export const portalCampLetterBodySchema = z.object({
  targetDeliveryDate: calendarDateSchema,
  recipientTitle: campLetterRecipientTitleSchema,
  body: campLetterBodySchema,
  senderName: campLetterOptionalSenderNameSchema.default(null),
});

export type PortalCampLetterBody = z.infer<typeof portalCampLetterBodySchema>;

export const shareLinkCampLetterBodySchema = z.object({
  targetDeliveryDate: calendarDateSchema,
  recipientTitle: campLetterRecipientTitleSchema,
  body: campLetterBodySchema,
  senderName: campLetterRequiredSenderNameSchema,
  writerEmail: emailSchema,
});

export type ShareLinkCampLetterBody = z.infer<typeof shareLinkCampLetterBodySchema>;

// On edit, the relative may omit writerEmail to keep the moderation email recorded when the letter was created.
export const updateShareLinkCampLetterBodySchema = shareLinkCampLetterBodySchema.extend({
  writerEmail: z.union([z.literal('').transform(() => undefined), emailSchema]).optional(),
});

export type UpdateShareLinkCampLetterBody = z.infer<typeof updateShareLinkCampLetterBodySchema>;

export const adminCampLetterSchema = z.object({
  id: z.uuid(),
  turnusId: z.uuid(),
  participantId: z.uuid(),
  registrationId: z.uuid(),
  participantFirstName: z.string(),
  participantLastName: z.string(),
  participantStatus: z.enum(PARTICIPANT_STATUSES),
  oddilId: z.uuid().nullable(),
  oddilName: z.string().nullable(),
  targetDeliveryDate: calendarDateSchema,
  status: z.enum(CAMP_LETTER_STATUSES),
  writerKind: z.enum(CAMP_LETTER_WRITER_KINDS),
  // Visible in admin moderation UI only; strictly never printed on the letter PDF.
  writerEmail: z.string(),
  recipientTitle: z.string(),
  body: z.string(),
  senderName: z.string().nullable(),
  hasPhoto: z.boolean(),
  photo: fileLinkSchema.nullable(),
  // True when pending and targetDeliveryDate < today (late letter from an earlier day).
  isLate: z.boolean(),
  // True when pending and targetDeliveryDate falls outside Turnus.startDate..Turnus.endDate.
  outOfTurnusDates: z.boolean(),
  printedAt: z.iso.datetime().nullable(),
  printedByName: z.string().nullable(),
  printBatchId: z.uuid().nullable(),
  declinedAt: z.iso.datetime().nullable(),
  declinedByName: z.string().nullable(),
  declineReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type AdminCampLetter = z.infer<typeof adminCampLetterSchema>;

export const zeroLettersParticipantSchema = z.object({
  participantId: z.uuid(),
  registrationId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  oddilId: z.uuid().nullable(),
  oddilName: z.string().nullable(),
});

export type ZeroLettersParticipant = z.infer<typeof zeroLettersParticipantSchema>;

export const campLetterQueueCountsSchema = z.object({
  dueToday: z.number().int().nonnegative(),
  dueTodayWithPhoto: z.number().int().nonnegative(),
  dueTodayWithoutPhoto: z.number().int().nonnegative(),
  dueTodayLate: z.number().int().nonnegative(),
  upcoming: z.number().int().nonnegative(),
  printed: z.number().int().nonnegative(),
  declined: z.number().int().nonnegative(),
  zeroLetters: z.number().int().nonnegative(),
  outOfTurnusDates: z.number().int().nonnegative(),
});

export type CampLetterQueueCounts = z.infer<typeof campLetterQueueCountsSchema>;

export const adminTurnusCampLettersSchema = z.object({
  campId: z.uuid(),
  campName: z.string(),
  turnusId: z.uuid(),
  turnusName: z.string(),
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
  today: calendarDateSchema,
  campLettersEnabled: z.boolean(),
  oddilyEnabled: z.boolean(),
  queue: z.enum(CAMP_LETTER_QUEUES),
  counts: campLetterQueueCountsSchema,
  letters: z.array(adminCampLetterSchema),
  zeroLettersParticipants: z.array(zeroLettersParticipantSchema),
});

export type AdminTurnusCampLetters = z.infer<typeof adminTurnusCampLettersSchema>;
