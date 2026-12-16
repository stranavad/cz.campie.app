import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { oddilParticipantParamsSchema } from './oddil.resource.ts';

export const assignParticipantBodySchema = z.object({
  oddilId: z.uuid().nullable(),
  includeFriends: z.boolean().default(false),
});

export type AssignParticipantBody = z.infer<typeof assignParticipantBodySchema>;

export const assignParticipantResponseSchema = z.object({
  movedParticipantIds: z.array(z.uuid()),
  oddilId: z.uuid().nullable(),
});

export type AssignParticipantResponse = z.infer<typeof assignParticipantResponseSchema>;

// Assigns or unassigns a Participant (and optionally their directly linked active friends), audited; Oddíly write.
export const assignParticipantToOddilEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/turnusy/:turnusId/oddily/participants/:participantId/assignment',
  params: oddilParticipantParamsSchema,
  body: assignParticipantBodySchema,
  response: assignParticipantResponseSchema,
});
