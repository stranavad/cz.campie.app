import { z } from 'zod';

export const TURNUS_MESSAGE_AUDIENCE_STATUSES = [
  'all',
  'unpaid',
  'overdue',
  'unsigned_consents',
  'missing_documents',
  'unfinished_health_record',
] as const;

export type TurnusMessageAudienceStatus = (typeof TURNUS_MESSAGE_AUDIENCE_STATUSES)[number];

export const TURNUS_MESSAGE_SUBJECT_MAX_LENGTH = 200;
export const TURNUS_MESSAGE_BODY_MAX_LENGTH = 20_000;

export const turnusMessageAudienceFilterSchema = z.object({
  status: z.enum(TURNUS_MESSAGE_AUDIENCE_STATUSES),
  boardingPlaceId: z.string().trim().min(1).max(100).optional(),
  oddilId: z.uuid().optional(),
});

export type TurnusMessageAudienceFilter = z.infer<typeof turnusMessageAudienceFilterSchema>;

export const undeliverableParticipantSchema = z.object({
  participantId: z.uuid(),
  participantName: z.string(),
  guardianNames: z.array(z.string()),
  guardianPhones: z.array(z.string()),
});

export type UndeliverableParticipant = z.infer<typeof undeliverableParticipantSchema>;

export const turnusMessageBoardingPlaceSchema = z.object({
  id: z.string(),
  label: z.string().nullable(),
});

export type TurnusMessageBoardingPlace = z.infer<typeof turnusMessageBoardingPlaceSchema>;

export const turnusMessageOddilSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export type TurnusMessageOddil = z.infer<typeof turnusMessageOddilSchema>;

export const turnusMessageSchema = z.object({
  id: z.uuid(),
  turnusId: z.uuid(),
  sentByAdminId: z.uuid().nullable(),
  sentByAdminName: z.string().nullable(),
  audienceFilter: turnusMessageAudienceFilterSchema,
  boardingPlaceLabel: z.string().nullable(),
  oddilName: z.string().nullable(),
  subject: z.string(),
  body: z.string(),
  recipientCount: z.number().int().nonnegative(),
  skippedUndeliverableCount: z.number().int().nonnegative(),
  sentAt: z.iso.datetime(),
});

export type TurnusMessage = z.infer<typeof turnusMessageSchema>;

// `turnus_message_no_recipients`: no Registered Participant matches the chosen filter.
export const TURNUS_MESSAGE_ERROR_CODES = ['turnus_message_no_recipients'] as const;

export type TurnusMessageErrorCode = (typeof TURNUS_MESSAGE_ERROR_CODES)[number];
