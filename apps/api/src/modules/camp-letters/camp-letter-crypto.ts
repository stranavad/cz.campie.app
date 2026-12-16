import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, GoneException } from '@nestjs/common';
import type { Request, Response } from 'express';

import {
  CAMP_LETTER_MAX_PHOTO_BYTES,
  CAMP_LETTER_PHOTO_CONTENT_TYPES,
  campLetterPayloadSchema,
  type AdminCampLetterErrorCode,
  type CampLetterErrorCode,
  type CampLetterPayload,
  type WriterCampLetter,
} from '@repo/schema/camp-letters';
import type { FileLink } from '@repo/schema/files';

import type { Encrypted, OrganisationCipher } from '../../core/encryption/cipher.ts';
import type { StoreLimits } from '../../core/files/file.service.ts';
import type { CampLetterEntity } from '../../repositories/camp-letters/camp-letter/camp-letter.entity.ts';

// Per-writer cookie for anonymous share-link writers, scoped strictly to this exact host.
export const SHARE_WRITER_COOKIE = '__Host-camp_letter_writer';

const SHARE_WRITER_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
} as const;

// 60 days covers the full 14-day pre-camp window plus any Turnus length.
const SHARE_WRITER_COOKIE_LIFETIME_MS = 60 * 24 * 60 * 60 * 1000;

export const CAMP_LETTER_PHOTO_LIMITS: StoreLimits = {
  allow: CAMP_LETTER_PHOTO_CONTENT_TYPES,
  maxBytes: CAMP_LETTER_MAX_PHOTO_BYTES,
  stripMetadata: true,
};

/**
 * Hash a share-link bearer token or per-writer cookie token using SHA-256 hex.
 * @param token the raw opaque token
 */
export function hashCampLetterToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Encrypt a Camp letter's content payload with the Organisation's cipher.
 * @param cipher the Organisation's cipher
 * @param payload recipientTitle, body and senderName
 */
export function sealCampLetterPayload(cipher: OrganisationCipher, payload: CampLetterPayload): Encrypted {
  return cipher.encrypt(JSON.stringify(payload));
}

/**
 * Decrypt and parse a Camp letter's content payload with the Organisation's cipher.
 * @param cipher the Organisation's cipher
 * @param encryptedPayload stored ciphertext
 */
export function openCampLetterPayload(cipher: OrganisationCipher, encryptedPayload: Encrypted): CampLetterPayload {
  return campLetterPayloadSchema.parse(JSON.parse(cipher.decrypt(encryptedPayload)) as unknown);
}

/**
 * Shape a writer's own Camp letter entity into its wire DTO.
 * @param letter the Camp letter entity
 * @param cipher the Organisation's cipher
 * @param photoLinks short-lived download links indexed by file id
 */
export function toWriterCampLetterDto(
  letter: CampLetterEntity,
  cipher: OrganisationCipher,
  photoLinks: ReadonlyMap<string, FileLink>,
): WriterCampLetter {
  const payload = openCampLetterPayload(cipher, letter.encryptedPayload);

  return {
    id: letter.id,
    participantId: letter.participantId,
    targetDeliveryDate: letter.targetDeliveryDate,
    status: letter.status,
    recipientTitle: payload.recipientTitle,
    body: payload.body,
    senderName: payload.senderName,
    photo: letter.photoFileId === null ? null : (photoLinks.get(letter.photoFileId) ?? null),
    createdAt: letter.createdAt.toISOString(),
    updatedAt: letter.updatedAt.toISOString(),
    printedAt: letter.printedAt?.toISOString() ?? null,
  };
}

/**
 * Compute sorted calendar dates that have reached the daily limit across all writers and statuses.
 * @param letters all letters for one Participant
 * @param dailyLimit platform daily limit per Participant per target delivery date
 */
export function takenDatesOf(letters: readonly CampLetterEntity[], dailyLimit: number): string[] {
  const counts = new Map<string, number>();

  for (const letter of letters) {
    counts.set(letter.targetDeliveryDate, (counts.get(letter.targetDeliveryDate) ?? 0) + 1);
  }

  return [...counts.entries()]
    .filter(([, total]) => total >= dailyLimit)
    .map(([date]) => date)
    .sort();
}

/**
 * Read the per-writer share-link cookie from a request, if present.
 * @param request the HTTP request
 */
export function readShareWriterCookie(request: Request): string | null {
  const prefix = `${SHARE_WRITER_COOKIE}=`;

  for (const pair of (request.headers.cookie ?? '').split(';')) {
    const trimmed = pair.trim();

    if (trimmed.startsWith(prefix) && trimmed.length > prefix.length) {
      return trimmed.slice(prefix.length);
    }
  }

  return null;
}

/**
 * Set the per-writer httpOnly cookie on a share-link response.
 * @param response the HTTP response
 * @param token the generated random writer token
 * @param now current instant
 */
export function writeShareWriterCookie(response: Response, token: string, now: Date): void {
  const expires = new Date(now.getTime() + SHARE_WRITER_COOKIE_LIFETIME_MS);

  response.cookie(SHARE_WRITER_COOKIE, token, { ...SHARE_WRITER_COOKIE_OPTIONS, expires });
}

/**
 * Build a ForbiddenException carrying a stable Camp letter error code.
 * @param code stable error code
 * @param message human-readable diagnostic message
 */
export function campLettersForbidden(
  code: CampLetterErrorCode | AdminCampLetterErrorCode,
  message: string,
): ForbiddenException {
  return new ForbiddenException({ code, message });
}

/**
 * Build a ConflictException carrying a stable Camp letter error code.
 * @param code stable error code
 * @param message human-readable diagnostic message
 */
export function campLettersConflict(
  code: CampLetterErrorCode | AdminCampLetterErrorCode,
  message: string,
): ConflictException {
  return new ConflictException({ code, message });
}

/**
 * Build a BadRequestException carrying a stable Camp letter error code.
 * @param code stable error code
 * @param message human-readable diagnostic message
 */
export function campLettersBadRequest(
  code: CampLetterErrorCode | AdminCampLetterErrorCode,
  message: string,
): BadRequestException {
  return new BadRequestException({ code, message });
}

/**
 * Build a GoneException carrying a stable Camp letter error code.
 * @param code stable error code
 * @param message human-readable diagnostic message
 */
export function campLettersGone(code: CampLetterErrorCode | AdminCampLetterErrorCode, message: string): GoneException {
  return new GoneException({ code, message });
}
