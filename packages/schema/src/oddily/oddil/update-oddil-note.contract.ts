import { z } from 'zod';

import { defineEndpoint, multilineText } from '@repo/schema/shared';

import { MAX_ODDIL_NOTE_LENGTH, oddilParticipantParamsSchema } from './oddil.resource.ts';

export const updateOddilNoteBodySchema = z
  .object({
    note: multilineText(MAX_ODDIL_NOTE_LENGTH).optional(),
    campFriendHandled: z.boolean().optional(),
  })
  .refine((body) => body.note !== undefined || body.campFriendHandled !== undefined, 'oddil_note_change_empty');

export type UpdateOddilNoteBody = z.infer<typeof updateOddilNoteBodySchema>;

export const oddilNoteSchema = z.object({
  participantId: z.uuid(),
  note: z.string(),
  campFriendHandled: z.boolean(),
});

export type OddilNote = z.infer<typeof oddilNoteSchema>;

// Updates a Participant's private Oddíly note and/or marks their free-text campFriend as handled, audited; Oddíly write.
export const updateOddilNoteEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/turnusy/:turnusId/oddily/participants/:participantId/note',
  params: oddilParticipantParamsSchema,
  body: updateOddilNoteBodySchema,
  response: oddilNoteSchema,
});
