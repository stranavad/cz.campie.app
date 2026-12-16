import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import {
  createdCampLetterShareLinkSchema,
  portalCampLetterBodySchema,
  portalCampLettersSchema,
  writerCampLetterSchema,
} from '../camp-letter/camp-letter.resource.ts';

export const portalCampLettersRegistrationParamsSchema = z.object({ registrationId: z.uuid() });
export type PortalCampLettersRegistrationParams = z.infer<typeof portalCampLettersRegistrationParamsSchema>;

export const portalCampLetterParticipantParamsSchema = z.object({ participantId: z.uuid() });
export type PortalCampLetterParticipantParams = z.infer<typeof portalCampLetterParticipantParamsSchema>;

export const portalCampLetterParamsSchema = z.object({ letterId: z.uuid() });
export type PortalCampLetterParams = z.infer<typeof portalCampLetterParamsSchema>;

export const portalShareLinkParamsSchema = z.object({
  participantId: z.uuid(),
  shareLinkId: z.uuid(),
});
export type PortalShareLinkParams = z.infer<typeof portalShareLinkParamsSchema>;

export const portalCancelShareLinkLetterParamsSchema = z.object({
  participantId: z.uuid(),
  letterId: z.uuid(),
});
export type PortalCancelShareLinkLetterParams = z.infer<typeof portalCancelShareLinkLetterParamsSchema>;

export const revokeCampLetterShareLinkResponseSchema = z.object({
  deletedPendingLetters: z.number().int().nonnegative(),
});
export type RevokeCampLetterShareLinkResponse = z.infer<typeof revokeCampLetterShareLinkResponseSchema>;

// Lists Camp letters state, anonymous takenDates, own letters, and (for legal Guardians) share links
// and pending share-link letters for every Participant of a Registration.
export const getPortalCampLettersEndpoint = defineEndpoint({
  method: 'GET',
  path: '/portal/registrations/:registrationId/camp-letters',
  params: portalCampLettersRegistrationParamsSchema,
  response: portalCampLettersSchema,
});

// Writes a new pending Camp letter for one Participant.
export const createPortalCampLetterEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/participants/:participantId/camp-letters',
  params: portalCampLetterParticipantParamsSchema,
  body: portalCampLetterBodySchema,
  response: writerCampLetterSchema,
});

// Edits the signed-in writer's own pending Camp letter.
export const updatePortalCampLetterEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/portal/camp-letters/:letterId',
  params: portalCampLetterParamsSchema,
  body: portalCampLetterBodySchema,
  response: writerCampLetterSchema,
});

// Deletes the signed-in writer's own pending Camp letter and its stored photo, freeing the daily slot.
export const deletePortalCampLetterEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/portal/camp-letters/:letterId',
  params: portalCampLetterParamsSchema,
});

// Uploads or replaces the encrypted back-side photo of the signed-in writer's own pending Camp letter.
export const uploadPortalCampLetterPhotoEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/camp-letters/:letterId/photo',
  params: portalCampLetterParamsSchema,
  upload: true,
  response: writerCampLetterSchema,
  status: 200,
});

// Removes the back-side photo of the signed-in writer's own pending Camp letter.
export const deletePortalCampLetterPhotoEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/portal/camp-letters/:letterId/photo',
  params: portalCampLetterParamsSchema,
  response: writerCampLetterSchema,
  status: 200,
});

// Generates a revocable relative share link for one Participant (legal Guardians only).
export const createCampLetterShareLinkEndpoint = defineEndpoint({
  method: 'POST',
  path: '/portal/participants/:participantId/letter-share-links',
  params: portalCampLetterParticipantParamsSchema,
  response: createdCampLetterShareLinkSchema,
});

// Revokes a relative share link and deletes all pending letters created through it (legal Guardians only).
export const revokeCampLetterShareLinkEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/portal/participants/:participantId/letter-share-links/:shareLinkId',
  params: portalShareLinkParamsSchema,
  response: revokeCampLetterShareLinkResponseSchema,
  status: 200,
});

// Cancels one pending letter created via any share link for this child (legal Guardians only).
export const cancelShareLinkCampLetterEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/portal/participants/:participantId/share-link-letters/:letterId',
  params: portalCancelShareLinkLetterParamsSchema,
});
