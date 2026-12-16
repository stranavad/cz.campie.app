import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

import { answerValueSchema, type AnswerValue } from '@repo/schema/form-engine';
import {
  HEALTH_ATTACHMENT_CONTENT_TYPES,
  HEALTH_ATTACHMENT_MAX_BYTES,
  healthFormFields,
  healthMedicationSchema,
  type HealthFormDefinition,
  type HealthMedication,
} from '@repo/schema/health';

import type { OrganisationCipher } from '../../../core/encryption/cipher.ts';
import type { HealthRecordEntity } from './health-record.entity.ts';

export interface StoredHealthPayload {
  readonly answers: Record<string, AnswerValue>;
  readonly medications: HealthMedication[];
}

export const HEALTH_ATTACHMENT_LIMITS = {
  allow: HEALTH_ATTACHMENT_CONTENT_TYPES,
  maxBytes: HEALTH_ATTACHMENT_MAX_BYTES,
};

export const EMPTY_HEALTH_PAYLOAD: StoredHealthPayload = { answers: {}, medications: [] };

const storedHealthPayloadSchema = z.object({
  answers: z.record(z.string(), answerValueSchema).default({}),
  medications: z
    .array(
      healthMedicationSchema.extend({
        purpose: z.string().nullable().default(null),
      }),
    )
    .default([]),
});

/**
 * Shape non-sensitive metadata of a Health record row for the audit log, never including ciphertext or answers.
 * @param row the stored Health record
 */
export function auditHealthRowOf(row: HealthRecordEntity) {
  return {
    status: row.status,
    source: row.source,
    version: row.version,
    completedAt: row.completedAt,
  };
}

/**
 * Name every encrypted field whose plaintext value changed between two payloads, never logging values.
 * @param before prior payload
 * @param after next payload
 */
export function changedHealthEncryptedFields(before: StoredHealthPayload, after: StoredHealthPayload): string[] {
  const keys = new Set([...Object.keys(before.answers), ...Object.keys(after.answers)]);
  const changed: string[] = [];

  for (const key of keys) {
    if (!isDeepStrictEqual(before.answers[key], after.answers[key])) {
      changed.push(key);
    }
  }

  if (!isDeepStrictEqual(before.medications, after.medications)) {
    changed.push('medications');
  }

  return changed;
}

/**
 * Decrypt a Health record's sealed JSON payload.
 * @param cipher Organisation cipher
 * @param record stored Health record, or null for an uncreated record
 */
export function openHealthPayload(cipher: OrganisationCipher, record: HealthRecordEntity | null): StoredHealthPayload {
  if (record === null) {
    return EMPTY_HEALTH_PAYLOAD;
  }

  return storedHealthPayloadSchema.parse(JSON.parse(cipher.decrypt(record.encryptedPayload)));
}

/**
 * Filter a payload to keys present in a target Health form version, used when an In progress record upgrades to
 * a newer published version that removed fields or disabled medications.
 * @param payload decrypted prior payload
 * @param definition target form definition
 */
export function projectHealthPayloadToDefinition(
  payload: StoredHealthPayload,
  definition: HealthFormDefinition,
): StoredHealthPayload {
  const active = new Set(healthFormFields(definition).map(({ key }) => key));
  const answers = Object.fromEntries(Object.entries(payload.answers).filter(([key]) => active.has(key)));
  const medications = definition.medications === 'off' ? [] : payload.medications;

  return { answers, medications };
}
