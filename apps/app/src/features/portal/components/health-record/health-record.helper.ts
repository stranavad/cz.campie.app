import { z } from 'zod';

import { answerValueSchema, type AnswerValue, type FormField } from '@repo/schema/form-engine';
import {
  healthFormFields,
  type GuardianParticipantHealthRecord,
  type HealthAnswerError,
  type HealthFormDefinition,
  type HealthMedicationInput,
} from '@repo/schema/health';
import type { FieldError } from '@repo/schema/shared';

import {
  ALERTS_AND_ALLERGIES_KEYS,
  DRAFT_STORAGE_PREFIX,
  HEALTH_AND_NOTES_KEYS,
  INSURER_AND_GP_KEYS,
  KNOWN_HEALTH_FAILURE_CODES,
  SIBLING_COPY_KEYS,
  type KnownHealthFailureCode,
} from '@/features/portal/components/health-record/health-record.constant';
import { HttpError } from '@/lib/api';

export interface MedicationDraft {
  readonly name: string;
  readonly dosage: string;
  readonly purpose: string;
  readonly selfAdminister: boolean;
}

export interface StoredHealthDraft {
  readonly formVersionId: string;
  readonly baseVersion: number;
  readonly answers: Record<string, AnswerValue>;
  readonly medications: MedicationDraft[];
}

const storedHealthDraftSchema = z.object({
  formVersionId: z.string(),
  baseVersion: z.number().int().min(0),
  answers: z.record(z.string(), answerValueSchema),
  medications: z.array(
    z.object({
      name: z.string(),
      dosage: z.string(),
      purpose: z.string(),
      selfAdminister: z.boolean(),
    }),
  ),
});

export interface HealthFieldGroups {
  readonly insurerAndGp: FormField[];
  readonly alertsAndAllergies: FormField[];
  readonly healthAndNotes: FormField[];
  readonly custom: FormField[];
}

/**
 * Group active Health record fields into clear sections for the Guardian portal form.
 * @param definition active Health form definition
 */
export function groupHealthFields(definition: HealthFormDefinition): HealthFieldGroups {
  const fields = healthFormFields(definition);
  const byKey = new Map(fields.filter((field) => field.tier === 'standard').map((field) => [field.key, field]));
  const pick = (keys: readonly string[]) =>
    keys.flatMap((key) => {
      const found = byKey.get(key);

      return found === undefined ? [] : [found];
    });
  const grouped = new Set<string>([...INSURER_AND_GP_KEYS, ...ALERTS_AND_ALLERGIES_KEYS, ...HEALTH_AND_NOTES_KEYS]);
  const remainingStandard = fields.filter((field) => field.tier === 'standard' && !grouped.has(field.key));

  return {
    insurerAndGp: pick(INSURER_AND_GP_KEYS),
    alertsAndAllergies: pick(ALERTS_AND_ALLERGIES_KEYS),
    healthAndNotes: [...pick(HEALTH_AND_NOTES_KEYS), ...remainingStandard],
    custom: fields.filter((field) => field.tier === 'custom'),
  };
}

/**
 * Convert server medication records into editable draft rows.
 * @param medications medications returned by the API
 */
export function toMedicationDrafts(
  medications: readonly {
    readonly name: string;
    readonly dosage: string;
    readonly purpose: string | null;
    readonly selfAdminister: boolean;
  }[],
): MedicationDraft[] {
  return medications.map(({ name, dosage, purpose, selfAdminister }) => ({
    name,
    dosage,
    purpose: purpose ?? '',
    selfAdminister,
  }));
}

/**
 * Convert editable medication draft rows into the wire payload shape.
 * @param drafts editable medication rows
 */
export function toMedicationPayload(drafts: readonly MedicationDraft[]): HealthMedicationInput[] {
  return drafts.map(({ name, dosage, purpose, selfAdminister }) => ({
    name,
    dosage,
    purpose: purpose.trim() === '' ? null : purpose,
    selfAdminister,
  }));
}

/**
 * Check whether two Health record drafts are structurally equal.
 * @param left first answers + medications snapshot
 * @param right second answers + medications snapshot
 */
export function sameHealthDraft(
  left: { readonly answers: Record<string, AnswerValue>; readonly medications: readonly MedicationDraft[] },
  right: { readonly answers: Record<string, AnswerValue>; readonly medications: readonly MedicationDraft[] },
): boolean {
  return (
    JSON.stringify(normalizeAnswers(left.answers)) === JSON.stringify(normalizeAnswers(right.answers)) &&
    JSON.stringify(left.medications) === JSON.stringify(right.medications)
  );
}

function normalizeAnswers(answers: Record<string, AnswerValue>): Record<string, AnswerValue> {
  const entries = Object.entries(answers)
    .filter(([, value]) => value !== '' && value !== null && !(Array.isArray(value) && value.length === 0))
    .sort(([a], [b]) => a.localeCompare(b));

  return Object.fromEntries(entries);
}

/**
 * Tell whether a sibling record has insurer or GP details worth copying.
 * @param sibling another child's Health record in the Registration
 */
export function hasCopyableInsurerOrGp(sibling: GuardianParticipantHealthRecord): boolean {
  return SIBLING_COPY_KEYS.some((key) => {
    const value = sibling.answers[key];

    return typeof value === 'string' && value.trim() !== '';
  });
}

/**
 * Copy active insurer and GP answers from a sibling onto the current answers map.
 * @param target current child's answers
 * @param source sibling's answers
 * @param definition current child's Health form definition
 */
export function copySiblingInsurerAndGp(
  target: Record<string, AnswerValue>,
  source: Record<string, AnswerValue>,
  definition: HealthFormDefinition,
): Record<string, AnswerValue> {
  const active = new Set(healthFormFields(definition).map(({ key }) => key));
  const next: Record<string, AnswerValue> = { ...target };

  for (const key of SIBLING_COPY_KEYS) {
    if (active.has(key) && source[key] !== undefined) {
      next[key] = source[key];
    }
  }

  if (next.insurer !== 'other') {
    delete next.insurerOther;
  }

  return next;
}

function storageKey(registrationId: string, participantId: string): string {
  return `${DRAFT_STORAGE_PREFIX}${registrationId}:${participantId}`;
}

/**
 * Read a locally cached draft from sessionStorage when it matches the server's form version and base version.
 * @param registrationId Registration id
 * @param participantId Participant id
 * @param formVersionId active form version id
 * @param baseVersion server concurrency version
 */
export function readStoredDraft(
  registrationId: string,
  participantId: string,
  formVersionId: string,
  baseVersion: number,
): StoredHealthDraft | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(registrationId, participantId));

    if (raw === null) {
      return null;
    }

    const parsed = storedHealthDraftSchema.safeParse(JSON.parse(raw));

    if (!parsed.success || parsed.data.formVersionId !== formVersionId || parsed.data.baseVersion !== baseVersion) {
      return null;
    }

    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * Persist an unsaved Health record draft in sessionStorage.
 * @param registrationId Registration id
 * @param participantId Participant id
 * @param draft draft snapshot
 */
export function writeStoredDraft(registrationId: string, participantId: string, draft: StoredHealthDraft): void {
  try {
    window.sessionStorage.setItem(storageKey(registrationId, participantId), JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

/**
 * Clear a Participant's cached Health record draft from sessionStorage.
 * @param registrationId Registration id
 * @param participantId Participant id
 */
export function clearStoredDraft(registrationId: string, participantId: string): void {
  try {
    window.sessionStorage.removeItem(storageKey(registrationId, participantId));
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Remove every locally cached Health record draft from sessionStorage (used on logout or 401 expiry so
 * plaintext health data never outlives the guardian session on a shared device).
 */
export function clearAllStoredHealthDrafts(): void {
  try {
    const keys: string[] = [];

    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);

      if (key !== null && key.startsWith(DRAFT_STORAGE_PREFIX)) {
        keys.push(key);
      }
    }

    for (const key of keys) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Map a path array (`['answers', 'cave']` or `['medications', 0, 'dosage']`) to a flat lookup key.
 * @param path error path segments
 */
export function errorPathKey(path: readonly (string | number)[]): string {
  return path.join('.');
}

/**
 * Convert validation errors into a flat map keyed by dotted path.
 * @param errors errors from checkHealthAnswers or HttpError.details.fields
 */
export function indexFieldErrors(
  errors: readonly (HealthAnswerError | FieldError)[],
): ReadonlyMap<string, { readonly code: string; readonly params?: Readonly<Record<string, number>> }> {
  const map = new Map<string, { readonly code: string; readonly params?: Readonly<Record<string, number>> }>();

  for (const error of errors) {
    const key = errorPathKey(error.path);

    if (!map.has(key)) {
      map.set(key, { code: error.code, params: error.params });
    }
  }

  return map;
}

function isKnownHealthFailureCode(code: string): code is KnownHealthFailureCode {
  return (KNOWN_HEALTH_FAILURE_CODES as readonly string[]).includes(code);
}

/**
 * Resolve a known translation key for an API failure, or 'unexpected'.
 * @param error thrown error
 */
export function failureCodeOf(error: unknown): KnownHealthFailureCode | 'unexpected' {
  if (error instanceof HttpError && error.code !== undefined && isKnownHealthFailureCode(error.code)) {
    return error.code;
  }

  return 'unexpected';
}

/**
 * Format a byte count into a short Czech human-readable label.
 * @param bytes file size in bytes
 */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }

  return `${Math.max(1, Math.round(bytes / 1024))} kB`;
}
