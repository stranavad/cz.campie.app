import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { oddilParticipantParamsSchema } from './oddil.resource.ts';

export const setParticipantFriendsBodySchema = z.object({
  friendIds: z.array(z.uuid()),
});

export type SetParticipantFriendsBody = z.infer<typeof setParticipantFriendsBodySchema>;

export const setParticipantFriendsResponseSchema = z.object({
  participantId: z.uuid(),
  friendIds: z.array(z.uuid()),
});

export type SetParticipantFriendsResponse = z.infer<typeof setParticipantFriendsResponseSchema>;

// Replaces a Participant's active symmetric Friend preferences within the Turnus, audited; Oddíly write.
export const setParticipantFriendsEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/turnusy/:turnusId/oddily/participants/:participantId/friends',
  params: oddilParticipantParamsSchema,
  body: setParticipantFriendsBodySchema,
  response: setParticipantFriendsResponseSchema,
});
