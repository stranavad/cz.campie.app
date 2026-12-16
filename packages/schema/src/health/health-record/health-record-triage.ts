import { z } from 'zod';

import type { AnswerValue } from '@repo/schema/form-engine';

import { HEALTH_SWIMMER_LEVELS, type HealthSwimmerLevel } from '../health-field-catalogue/health-field-catalogue.ts';
import type { HealthMedication } from '../health-sections/health-sections.ts';

export const healthRecordTriageFlagsSchema = z.object({
  hasCave: z.boolean(),
  hasEpipen: z.boolean(),
  hasAllergies: z.boolean(),
  hasMedications: z.boolean(),
  hasDiet: z.boolean(),
  swimmer: z.enum(HEALTH_SWIMMER_LEVELS).nullable(),
  bedwetting: z.boolean().nullable(),
});

export type HealthRecordTriageFlags = z.infer<typeof healthRecordTriageFlagsSchema>;

export const EMPTY_TRIAGE_FLAGS: HealthRecordTriageFlags = {
  hasCave: false,
  hasEpipen: false,
  hasAllergies: false,
  hasMedications: false,
  hasDiet: false,
  swimmer: null,
  bedwetting: null,
};

function nonEmptyText(value: AnswerValue | undefined): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

function isSwimmerLevel(value: AnswerValue | undefined): value is HealthSwimmerLevel {
  return typeof value === 'string' && HEALTH_SWIMMER_LEVELS.some((level) => level === value);
}

/**
 * Compute clinical triage flags in memory from decrypted Health record answers and medications.
 * `hasEpipen` is always evaluated independently of `cave` so EpiPen alerts never depend on `cave` text.
 * @param answers decrypted Health record answers
 * @param medications decrypted medications list
 */
export function computeHealthTriageFlags(
  answers: Readonly<Record<string, AnswerValue>>,
  medications: readonly HealthMedication[],
): HealthRecordTriageFlags {
  return {
    hasCave: nonEmptyText(answers.cave),
    hasEpipen: answers.hasEpipen === true,
    hasAllergies:
      nonEmptyText(answers.allergiesFood) ||
      nonEmptyText(answers.allergiesInsect) ||
      nonEmptyText(answers.allergiesMedication) ||
      nonEmptyText(answers.allergiesOther),
    hasMedications: medications.length > 0,
    hasDiet: nonEmptyText(answers.dietRestrictions),
    swimmer: isSwimmerLevel(answers.swimmer) ? answers.swimmer : null,
    bedwetting: typeof answers.bedwetting === 'boolean' ? answers.bedwetting : null,
  };
}

/**
 * Resolve the clinical insurer display value from a Participant's Health record answers with fallback to
 * Registration-form answers. Returns a standard Czech insurer code ('111'..'213'), the custom insurer name
 * when 'other' is filled, or null when unknown.
 * @param healthAnswers decrypted Health record answers
 * @param registrationAnswers decrypted Registration-form participant answers
 */
export function resolveClinicalInsurer(
  healthAnswers: Readonly<Record<string, AnswerValue>>,
  registrationAnswers: Readonly<Record<string, AnswerValue>>,
): string | null {
  const fromHealth = healthAnswers.insurer;

  if (typeof fromHealth === 'string' && fromHealth.trim() !== '') {
    if (fromHealth === 'other') {
      const other = healthAnswers.insurerOther;

      return typeof other === 'string' && other.trim() !== '' ? other.trim() : 'other';
    }

    return fromHealth;
  }

  const fromRegistration = registrationAnswers.insurer;

  return typeof fromRegistration === 'string' && fromRegistration.trim() !== '' ? fromRegistration : null;
}
