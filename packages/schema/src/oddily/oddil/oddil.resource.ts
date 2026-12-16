import { z } from 'zod';

import { PARTICIPANT_GENDERS } from '../stats/oddil-stats.ts';

export const MAX_ODDIL_NAME_LENGTH = 100;
export const MAX_ODDIL_NOTE_LENGTH = 5000;

export const ODDIL_ERROR_CODES = ['oddil_reorder_mismatch', 'oddil_friend_invalid', 'oddil_note_change_empty'] as const;

export type OddilErrorCode = (typeof ODDIL_ERROR_CODES)[number];

export const oddilTurnusParamsSchema = z.object({ turnusId: z.uuid() });

export type OddilTurnusParams = z.infer<typeof oddilTurnusParamsSchema>;

export const oddilParamsSchema = z.object({ turnusId: z.uuid(), oddilId: z.uuid() });

export type OddilParams = z.infer<typeof oddilParamsSchema>;

export const oddilParticipantParamsSchema = z.object({ turnusId: z.uuid(), participantId: z.uuid() });

export type OddilParticipantParams = z.infer<typeof oddilParticipantParamsSchema>;

export const oddilSchema = z.object({
  id: z.uuid(),
  turnusId: z.uuid(),
  name: z.string(),
  position: z.number().int().min(0),
});

export type Oddil = z.infer<typeof oddilSchema>;

// Non-clinical Participant summary on the Oddíly board; zero health data leaves the server here.
export const oddilParticipantSchema = z.object({
  id: z.uuid(),
  registrationId: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  gender: z.enum(PARTICIPANT_GENDERS).nullable(),
  ageOnStart: z.number().int().nullable(),
  oddilId: z.uuid().nullable(),
  campFriend: z.string().nullable(),
  campFriendHandled: z.boolean(),
  note: z.string(),
  friendIds: z.array(z.uuid()),
  hasDeclinedOrMissingConsent: z.boolean(),
});

export type OddilParticipant = z.infer<typeof oddilParticipantSchema>;

export const oddilBoardSchema = z.object({
  turnusId: z.uuid(),
  genderFieldEnabled: z.boolean(),
  oddily: z.array(oddilSchema),
  participants: z.array(oddilParticipantSchema),
});

export type OddilBoard = z.infer<typeof oddilBoardSchema>;
