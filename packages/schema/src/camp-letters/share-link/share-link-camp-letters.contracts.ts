import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import {
  shareLinkCampLetterBodySchema,
  shareLinkCampLettersSchema,
  updateShareLinkCampLetterBodySchema,
  writerCampLetterSchema,
} from '../camp-letter/camp-letter.resource.ts';

const tokenSchema = z.string().min(1).max(128);

export const shareLinkTokenParamsSchema = z.object({ token: tokenSchema });
export type ShareLinkTokenParams = z.infer<typeof shareLinkTokenParamsSchema>;

export const shareLinkLetterParamsSchema = z.object({
  token: tokenSchema,
  letterId: z.uuid(),
});
export type ShareLinkLetterParams = z.infer<typeof shareLinkLetterParamsSchema>;

// Public-on-subdomain share-link view: Camp branding, child's first name, takenDates and only letters
// belonging to this browser's httpOnly per-writer cookie.
export const getShareLinkCampLettersEndpoint = defineEndpoint({
  method: 'GET',
  path: '/public-camp-letters/:token',
  params: shareLinkTokenParamsSchema,
  response: shareLinkCampLettersSchema,
});

// Creates a pending Camp letter via a relative share link, scoped to the per-writer cookie.
export const createShareLinkCampLetterEndpoint = defineEndpoint({
  method: 'POST',
  path: '/public-camp-letters/:token/letters',
  params: shareLinkTokenParamsSchema,
  body: shareLinkCampLetterBodySchema,
  response: writerCampLetterSchema,
});

// Edits a pending Camp letter created by this browser's per-writer cookie on this share link.
export const updateShareLinkCampLetterEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/public-camp-letters/:token/letters/:letterId',
  params: shareLinkLetterParamsSchema,
  body: updateShareLinkCampLetterBodySchema,
  response: writerCampLetterSchema,
});

// Deletes a pending Camp letter created by this browser's per-writer cookie on this share link.
export const deleteShareLinkCampLetterEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/public-camp-letters/:token/letters/:letterId',
  params: shareLinkLetterParamsSchema,
});

// Uploads or replaces the encrypted back-side photo of a pending share-link letter.
export const uploadShareLinkCampLetterPhotoEndpoint = defineEndpoint({
  method: 'POST',
  path: '/public-camp-letters/:token/letters/:letterId/photo',
  params: shareLinkLetterParamsSchema,
  upload: true,
  response: writerCampLetterSchema,
  status: 200,
});

// Removes the back-side photo of a pending share-link letter.
export const deleteShareLinkCampLetterPhotoEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/public-camp-letters/:token/letters/:letterId/photo',
  params: shareLinkLetterParamsSchema,
  response: writerCampLetterSchema,
  status: 200,
});
