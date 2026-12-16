import { z } from 'zod';

import type { Encrypted, OrganisationCipher } from '../../../core/encryption/cipher.ts';

const storedIncidentPayloadSchema = z.object({
  occurredAt: z.iso.datetime(),
  description: z.string(),
  procedure: z.string(),
  signature: z.string(),
  guardianDescription: z.string().nullable(),
});

export type StoredHealthIncidentPayload = z.infer<typeof storedIncidentPayloadSchema>;

/**
 * Seal one immutable Health incident revision payload with the Organisation's cipher.
 * @param cipher Organisation cipher
 * @param payload clinical wording and optional Guardian wording
 */
export function sealHealthIncidentPayload(cipher: OrganisationCipher, payload: StoredHealthIncidentPayload): Encrypted {
  return cipher.encrypt(JSON.stringify(payload));
}

/**
 * Decrypt and parse one immutable Health incident revision payload.
 * @param cipher Organisation cipher
 * @param encryptedPayload stored ciphertext
 */
export function openHealthIncidentPayload(
  cipher: OrganisationCipher,
  encryptedPayload: Encrypted,
): StoredHealthIncidentPayload {
  return storedIncidentPayloadSchema.parse(JSON.parse(cipher.decrypt(encryptedPayload)));
}

/**
 * List the names of encrypted incident payload fields that changed between two revisions, without ever
 * recording any clinical text.
 * @param before previous revision payload, or null on create
 * @param after new revision payload
 */
export function changedHealthIncidentEncryptedFields(
  before: StoredHealthIncidentPayload | null,
  after: StoredHealthIncidentPayload,
): string[] {
  const fields: (keyof StoredHealthIncidentPayload)[] = [
    'description',
    'procedure',
    'signature',
    'guardianDescription',
  ];

  return fields.filter((field) => {
    if (before === null) {
      return after[field] !== null && after[field] !== '';
    }

    return before[field] !== after[field];
  });
}
