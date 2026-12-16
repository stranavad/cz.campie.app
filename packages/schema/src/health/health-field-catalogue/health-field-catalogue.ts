import { z } from 'zod';

import type { PlatformOption, StandardFieldCatalogue } from '@repo/schema/form-engine';

/**
 * Name a Health record standard field's platform options by their i18n keys,
 * `health.standard.<field>.options.<value>`.
 * @param field the field's key
 * @param values the options' stored values
 */
function options(field: string, values: readonly string[]): PlatformOption[] {
  return values.map((value) => ({ value, labelKey: `health.standard.${field}.options.${value}` }));
}

const text = (max: number) => z.string().trim().min(1).max(max);

// Czech public health insurers by code, plus 'other' paired with insurerOther.
export const HEALTH_INSURER_CODES = ['111', '201', '205', '207', '209', '211', '213', 'other'] as const;

export type HealthInsurerCode = (typeof HEALTH_INSURER_CODES)[number];

export const HEALTH_SWIMMER_LEVELS = ['yes', 'weak', 'no'] as const;

export type HealthSwimmerLevel = (typeof HEALTH_SWIMMER_LEVELS)[number];

// The Health record's standard fields by stable platform key, matching Domino's preset. Every field is
// answered per Participant and carries sensitivity: 'health' unconditionally.
export const HEALTH_FIELD_CATALOGUE = {
  insurer: {
    scope: 'participant',
    labelKey: 'health.standard.insurer.label',
    sensitivity: 'health',
    input: 'choice',
    options: options('insurer', HEALTH_INSURER_CODES),
  },
  insurerOther: {
    scope: 'participant',
    labelKey: 'health.standard.insurerOther.label',
    sensitivity: 'health',
    input: 'text',
    schema: text(200),
  },
  gpName: {
    scope: 'participant',
    labelKey: 'health.standard.gpName.label',
    sensitivity: 'health',
    input: 'text',
    schema: text(200),
  },
  gpPhone: {
    scope: 'participant',
    labelKey: 'health.standard.gpPhone.label',
    sensitivity: 'health',
    input: 'text',
    schema: text(50),
  },
  cave: {
    scope: 'participant',
    labelKey: 'health.standard.cave.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(2000),
  },
  hasEpipen: {
    scope: 'participant',
    labelKey: 'health.standard.hasEpipen.label',
    sensitivity: 'health',
    input: 'yes_no',
    schema: z.boolean(),
  },
  allergiesFood: {
    scope: 'participant',
    labelKey: 'health.standard.allergiesFood.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(2000),
  },
  allergiesInsect: {
    scope: 'participant',
    labelKey: 'health.standard.allergiesInsect.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(2000),
  },
  allergiesMedication: {
    scope: 'participant',
    labelKey: 'health.standard.allergiesMedication.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(2000),
  },
  allergiesOther: {
    scope: 'participant',
    labelKey: 'health.standard.allergiesOther.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(2000),
  },
  dietRestrictions: {
    scope: 'participant',
    labelKey: 'health.standard.dietRestrictions.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(2000),
  },
  bedwetting: {
    scope: 'participant',
    labelKey: 'health.standard.bedwetting.label',
    sensitivity: 'health',
    input: 'yes_no',
    schema: z.boolean(),
  },
  swimmer: {
    scope: 'participant',
    labelKey: 'health.standard.swimmer.label',
    sensitivity: 'health',
    input: 'choice',
    options: options('swimmer', HEALTH_SWIMMER_LEVELS),
  },
  chronicConditions: {
    scope: 'participant',
    labelKey: 'health.standard.chronicConditions.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(4000),
  },
  psychologicalNotes: {
    scope: 'participant',
    labelKey: 'health.standard.psychologicalNotes.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(4000),
  },
  additionalInfo: {
    scope: 'participant',
    labelKey: 'health.standard.additionalInfo.label',
    sensitivity: 'health',
    input: 'long_text',
    schema: text(4000),
  },
} as const satisfies StandardFieldCatalogue;

export type HealthFieldKey = keyof typeof HEALTH_FIELD_CATALOGUE;

/**
 * Tell whether a key is one of the Health record's standard fields.
 * @param key an answer's key
 */
export function isHealthFieldKey(key: string): key is HealthFieldKey {
  return Object.hasOwn(HEALTH_FIELD_CATALOGUE, key);
}
