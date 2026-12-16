import { z } from 'zod';

import {
  diffVersions,
  FORM_ANSWER_ERROR_CODES,
  FORM_DEFINITION_ERROR_CODES,
  formDefinitionSchema,
  formDefinitionShape,
  isEmpty,
  type Answers,
  type AnswerValue,
  type CustomField,
  type FormField,
  type StandardFieldSpec,
} from '@repo/schema/form-engine';

import { HEALTH_FIELD_CATALOGUE, type HealthFieldKey } from '../health-field-catalogue/health-field-catalogue.ts';
import {
  HEALTH_ATTACHMENTS_STATES,
  HEALTH_MEDICATION_DOSAGE_MAX,
  HEALTH_MEDICATION_MAX_COUNT,
  HEALTH_MEDICATION_NAME_MAX,
  HEALTH_MEDICATION_PURPOSE_MAX,
  HEALTH_MEDICATIONS_STATES,
  type HealthAttachmentsState,
  type HealthMedication,
  type HealthMedicationInput,
  type HealthMedicationsState,
} from '../health-sections/health-sections.ts';

export const DEFAULT_COMPLETE_BY_DAYS_BEFORE_START = 14;
export const MAX_COMPLETE_BY_DAYS_BEFORE_START = 365;

export const completeByDaysBeforeStartSchema = z
  .number()
  .int()
  .min(0)
  .max(MAX_COMPLETE_BY_DAYS_BEFORE_START)
  .nullable();

export const HEALTH_FORM_DEFINITION_ERROR_CODES = [
  ...FORM_DEFINITION_ERROR_CODES,
  'health_field_must_be_health',
  'health_field_scope_participant',
  'health_insurer_other_without_insurer',
] as const;

export type HealthFormDefinitionErrorCode = (typeof HEALTH_FORM_DEFINITION_ERROR_CODES)[number];

export const HEALTH_ANSWER_ERROR_CODES = [
  ...FORM_ANSWER_ERROR_CODES,
  'health_medications_disabled',
  'health_medications_too_many',
] as const;

export type HealthAnswerErrorCode = (typeof HEALTH_ANSWER_ERROR_CODES)[number];

export interface HealthAnswerError {
  readonly path: readonly (string | number)[];
  readonly code: HealthAnswerErrorCode;
  readonly params?: Readonly<Record<string, number>>;
}

export const healthFormDefinitionShape = formDefinitionShape.extend({
  medications: z.enum(HEALTH_MEDICATIONS_STATES),
  attachments: z.enum(HEALTH_ATTACHMENTS_STATES),
});

export type HealthFormDefinition = z.infer<typeof healthFormDefinitionShape>;

// Validates a Camp's Health record configuration: standard fields from HEALTH_FIELD_CATALOGUE, custom fields
// always scoped per Participant, unconditionally health data and without surcharges, plus dedicated section
// toggles for Medications and Medical attachments.
export const healthFormDefinitionSchema = formDefinitionSchema(HEALTH_FIELD_CATALOGUE)
  .extend({
    medications: z.enum(HEALTH_MEDICATIONS_STATES),
    attachments: z.enum(HEALTH_ATTACHMENTS_STATES),
  })
  .superRefine((definition, context) => {
    const insurer = definition.standard.find((field) => field.key === 'insurer');
    const insurerOtherIndex = definition.standard.findIndex((field) => field.key === 'insurerOther');
    const insurerOther = insurerOtherIndex === -1 ? undefined : definition.standard[insurerOtherIndex];

    if (
      insurerOther !== undefined &&
      insurerOther.state !== 'off' &&
      (insurer === undefined || insurer.state === 'off')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['standard', insurerOtherIndex, 'state'],
        message: 'health_insurer_other_without_insurer',
      });
    }

    for (const [index, field] of definition.custom.entries()) {
      if (!field.health) {
        context.addIssue({
          code: 'custom',
          path: ['custom', index, 'health'],
          message: 'health_field_must_be_health',
        });
      }

      if (field.scope !== 'participant') {
        context.addIssue({
          code: 'custom',
          path: ['custom', index, 'scope'],
          message: 'health_field_scope_participant',
        });
      }
    }
  });

// Domino's default preset seeded lazily for a Camp on first access: every standard field optional,
// medications optional, attachments optional, no custom questions.
export const DEFAULT_HEALTH_FORM_DEFINITION: HealthFormDefinition = {
  standard: (Object.keys(HEALTH_FIELD_CATALOGUE) as HealthFieldKey[]).map((key) => ({
    key,
    state: 'optional',
  })),
  custom: [],
  medications: 'optional',
  attachments: 'optional',
};

/**
 * List the active standard and custom fields of a Health record definition, without registration core fields.
 * @param definition the Health record definition
 */
export function healthFormFields(definition: HealthFormDefinition): FormField[] {
  const standard: FormField[] = definition.standard.flatMap(({ key, state }) => {
    const spec: StandardFieldSpec | undefined = Object.hasOwn(HEALTH_FIELD_CATALOGUE, key)
      ? HEALTH_FIELD_CATALOGUE[key as HealthFieldKey]
      : undefined;

    if (spec === undefined || state === 'off') {
      return [];
    }

    const options =
      spec.input === 'choice' || spec.input === 'camp_choice'
        ? spec.options.map(({ value, labelKey }) => ({ value, label: null, labelKey }))
        : [];

    return [
      {
        tier: 'standard' as const,
        key,
        scope: 'participant' as const,
        required: state === 'required',
        labelKey: spec.labelKey,
        spec,
        options,
      },
    ];
  });

  const custom: FormField[] = definition.custom.map((field) => ({
    tier: 'custom' as const,
    key: field.id,
    scope: 'participant' as const,
    required: field.required,
    field,
  }));

  return [...standard, ...custom];
}

const SHORT_TEXT_MAX = 200;
const LONG_TEXT_MAX = 5000;

type Check =
  | { readonly ok: true; readonly value: AnswerValue }
  | { readonly ok: false; readonly error: Omit<HealthAnswerError, 'path'> };

const invalid: Check = { ok: false, error: { code: 'form_answer_invalid' } };

function checkText(value: unknown, max: number): Check {
  if (typeof value !== 'string') {
    return invalid;
  }

  const trimmed = value.trim();

  return trimmed.length > max
    ? { ok: false, error: { code: 'form_answer_too_long', params: { max } } }
    : { ok: true, value: trimmed };
}

function checkCalendarDate(value: AnswerValue): Check {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return invalid;
  }

  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;

  return real && year >= 1900 ? { ok: true, value } : invalid;
}

function checkCustom(field: CustomField, value: AnswerValue): Check {
  switch (field.type) {
    case 'short_text':
      return checkText(value, SHORT_TEXT_MAX);
    case 'long_text':
      return checkText(value, LONG_TEXT_MAX);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? { ok: true, value } : invalid;
    case 'date':
      return checkCalendarDate(value);
    case 'yes_no':
      return typeof value === 'boolean' ? { ok: true, value } : invalid;
    case 'single_choice':
      return typeof value === 'string' && field.options.some(({ id }) => id === value) ? { ok: true, value } : invalid;
    case 'multiple_choice': {
      const known = new Set(field.options.map(({ id }) => id));

      return Array.isArray(value) && new Set(value).size === value.length && value.every((id) => known.has(id))
        ? { ok: true, value }
        : invalid;
    }
  }
}

function checkStandard(field: Extract<FormField, { tier: 'standard' }>, value: AnswerValue): Check {
  const { spec } = field;

  if (!('schema' in spec)) {
    return typeof value === 'string' && field.options.some((option) => option.value === value)
      ? { ok: true, value }
      : invalid;
  }

  const result = spec.schema.safeParse(value);

  if (result.success) {
    return { ok: true, value: result.data as AnswerValue };
  }

  const tooBig = result.error.issues.find(
    (issue): issue is typeof issue & { maximum: number } =>
      issue.code === 'too_big' && 'maximum' in issue && typeof issue.maximum === 'number',
  );

  if (tooBig !== undefined) {
    return { ok: false, error: { code: 'form_answer_too_long', params: { max: tooBig.maximum } } };
  }

  return invalid;
}

export interface HealthAnswersInput {
  readonly answers: Answers;
  readonly medications?: readonly HealthMedicationInput[];
}

export interface CheckHealthAnswersOptions {
  // 'complete' checks all required fields and required medications; 'draft' validates provided values without
  // failing on missing required fields.
  readonly mode?: 'complete' | 'draft';
}

export interface CheckedHealthAnswers {
  readonly errors: HealthAnswerError[];
  readonly value: {
    readonly answers: Record<string, AnswerValue>;
    readonly medications: HealthMedication[];
  };
}

/**
 * Validate and normalise a Participant's Health record answers and medications against a Health record
 * definition.
 * @param definition the Health record definition
 * @param input answers and optional medications
 * @param options validation mode ('complete' by default, or 'draft' for In progress saves)
 */
export function checkHealthAnswers(
  definition: HealthFormDefinition,
  input: HealthAnswersInput,
  options: CheckHealthAnswersOptions = {},
): CheckedHealthAnswers {
  const mode = options.mode ?? 'complete';
  const fields = healthFormFields(definition);
  const errors: HealthAnswerError[] = [];
  const answers: Record<string, AnswerValue> = {};

  let insurerOtherField: Extract<FormField, { tier: 'standard' }> | undefined;

  for (const field of fields) {
    if (field.tier === 'standard' && field.key === 'insurerOther') {
      insurerOtherField = field;
      continue;
    }

    const answer = input.answers[field.key];

    if (isEmpty(answer)) {
      if (mode === 'complete' && field.required) {
        errors.push({ path: ['answers', field.key], code: 'form_answer_required' });
      }

      continue;
    }

    const checked =
      field.tier === 'standard'
        ? checkStandard(field, answer ?? null)
        : field.tier === 'custom'
          ? checkCustom(field.field, answer ?? null)
          : invalid;

    if (checked.ok) {
      answers[field.key] = checked.value;
    } else {
      errors.push({ path: ['answers', field.key], ...checked.error });
    }
  }

  // insurerOther pairs with insurer === 'other': required when completing with 'other', dropped otherwise.
  if (insurerOtherField !== undefined && answers.insurer === 'other') {
    const answer = input.answers.insurerOther;

    if (isEmpty(answer)) {
      if (mode === 'complete') {
        errors.push({ path: ['answers', 'insurerOther'], code: 'form_answer_required' });
      }
    } else {
      const checked = checkStandard(insurerOtherField, answer ?? null);

      if (checked.ok) {
        answers.insurerOther = checked.value;
      } else {
        errors.push({ path: ['answers', 'insurerOther'], ...checked.error });
      }
    }
  }

  const known = new Set(fields.map(({ key }) => key));

  for (const key of Object.keys(input.answers)) {
    if (!known.has(key)) {
      errors.push({ path: ['answers', key], code: 'form_answer_unknown' });
    }
  }

  const rawMedications = input.medications ?? [];
  const medications: HealthMedication[] = [];

  if (definition.medications === 'off') {
    if (rawMedications.length > 0) {
      errors.push({ path: ['medications'], code: 'health_medications_disabled' });
    }
  } else {
    if (mode === 'complete' && definition.medications === 'required' && rawMedications.length === 0) {
      errors.push({ path: ['medications'], code: 'form_answer_required' });
    }

    if (rawMedications.length > HEALTH_MEDICATION_MAX_COUNT) {
      errors.push({
        path: ['medications'],
        code: 'health_medications_too_many',
        params: { max: HEALTH_MEDICATION_MAX_COUNT },
      });
    }

    for (const [index, item] of rawMedications.slice(0, HEALTH_MEDICATION_MAX_COUNT).entries()) {
      const nameCheck = checkText(item.name, HEALTH_MEDICATION_NAME_MAX);
      const dosageCheck = checkText(item.dosage, HEALTH_MEDICATION_DOSAGE_MAX);
      let validItem = true;

      if (!nameCheck.ok) {
        errors.push({ path: ['medications', index, 'name'], ...nameCheck.error });
        validItem = false;
      } else if (nameCheck.value === '') {
        errors.push({ path: ['medications', index, 'name'], code: 'form_answer_required' });
        validItem = false;
      }

      if (!dosageCheck.ok) {
        errors.push({ path: ['medications', index, 'dosage'], ...dosageCheck.error });
        validItem = false;
      } else if (dosageCheck.value === '') {
        errors.push({ path: ['medications', index, 'dosage'], code: 'form_answer_required' });
        validItem = false;
      }

      let purpose: string | null = null;

      if (item.purpose !== undefined && item.purpose !== null) {
        const purposeCheck = checkText(item.purpose, HEALTH_MEDICATION_PURPOSE_MAX);

        if (!purposeCheck.ok) {
          errors.push({ path: ['medications', index, 'purpose'], ...purposeCheck.error });
          validItem = false;
        } else {
          purpose = purposeCheck.value === '' ? null : (purposeCheck.value as string);
        }
      }

      if (typeof item.selfAdminister !== 'boolean') {
        errors.push({ path: ['medications', index, 'selfAdminister'], code: 'form_answer_invalid' });
        validItem = false;
      }

      if (validItem && nameCheck.ok && dosageCheck.ok) {
        medications.push({
          name: nameCheck.value as string,
          dosage: dosageCheck.value as string,
          purpose,
          selfAdminister: item.selfAdminister,
        });
      }
    }
  }

  return { errors, value: { answers, medications } };
}

export interface HealthVersionDiff {
  readonly added: string[];
  readonly removed: string[];
  readonly changed: string[];
  readonly requiredAdded: string[];
  readonly medications: { readonly from: HealthMedicationsState; readonly to: HealthMedicationsState } | null;
  readonly attachments: { readonly from: HealthAttachmentsState; readonly to: HealthAttachmentsState } | null;
}

function requiredKeys(definition: HealthFormDefinition): Set<string> {
  return new Set([
    ...definition.standard.filter(({ state }) => state === 'required').map(({ key }) => key),
    ...definition.custom.filter(({ required }) => required).map(({ id }) => id),
  ]);
}

/**
 * Compare two versions of a Camp's Health record definition: added/removed/changed fields, fields that
 * became required, and built-in section state changes (Medications, Medical attachments).
 * @param earlier the earlier version
 * @param later the later version
 */
export function diffHealthVersions(earlier: HealthFormDefinition, later: HealthFormDefinition): HealthVersionDiff {
  const fieldsDiff = diffVersions(earlier, later);
  const earlierRequired = requiredKeys(earlier);
  const laterRequired = requiredKeys(later);

  return {
    ...fieldsDiff,
    requiredAdded: [...laterRequired].filter((key) => !earlierRequired.has(key)),
    medications:
      earlier.medications === later.medications ? null : { from: earlier.medications, to: later.medications },
    attachments:
      earlier.attachments === later.attachments ? null : { from: earlier.attachments, to: later.attachments },
  };
}
