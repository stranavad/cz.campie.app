import type { FormField } from '@repo/schema/form-engine';
import {
  HEALTH_INSURER_CODES,
  healthFormFields,
  type HealthFormDefinition,
  type TurnusHealthRecordItem,
} from '@repo/schema/health';

import { HttpError } from '@/lib/api';

export const TRIAGE_FILTERS = [
  'all',
  'caveEpipen',
  'medications',
  'allergiesDiet',
  'nonSwimmers',
  'incomplete',
  'paper',
] as const;

export type TriageFilter = (typeof TRIAGE_FILTERS)[number];

const INSURER_GP_KEYS = new Set(['insurer', 'insurerOther', 'gpName', 'gpPhone']);
const ALERTS_ALLERGIES_KEYS = new Set([
  'cave',
  'hasEpipen',
  'allergiesFood',
  'allergiesInsect',
  'allergiesMedication',
  'allergiesOther',
  'dietRestrictions',
]);

export function searchableText(value: string): string {
  return value.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().trim();
}

export function matchesTriageFilter(item: TurnusHealthRecordItem, filter: TriageFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'caveEpipen':
      return item.flags.hasCave || item.flags.hasEpipen;
    case 'medications':
      return item.flags.hasMedications;
    case 'allergiesDiet':
      return item.flags.hasAllergies || item.flags.hasDiet;
    case 'nonSwimmers':
      return item.flags.swimmer === 'no';
    case 'incomplete':
      return item.status === 'not_done' || item.status === 'in_progress';
    case 'paper':
      return item.source === 'paper';
  }
}

export function matchesParticipantSearch(item: TurnusHealthRecordItem, query: string): boolean {
  const needle = searchableText(query);

  if (needle === '') {
    return true;
  }

  return searchableText(`${item.firstName} ${item.lastName} ${item.firstName}`).includes(needle);
}

export function statusKeyOf(
  status: TurnusHealthRecordItem['status'],
  source: TurnusHealthRecordItem['source'],
): 'not_done' | 'in_progress' | 'filled' | 'paper' {
  if (status === 'filled' && source === 'paper') {
    return 'paper';
  }

  return status;
}

export function isKnownInsurerCode(value: string): boolean {
  return HEALTH_INSURER_CODES.some((code) => code === value);
}

export function groupAdminHealthFields(definition: HealthFormDefinition): {
  insurerAndGp: FormField[];
  alertsAndAllergies: FormField[];
  healthAndNotes: FormField[];
  custom: FormField[];
} {
  const fields = healthFormFields(definition);
  const insurerAndGp: FormField[] = [];
  const alertsAndAllergies: FormField[] = [];
  const healthAndNotes: FormField[] = [];
  const custom: FormField[] = [];

  for (const field of fields) {
    if (field.tier === 'custom') {
      custom.push(field);
    } else if (INSURER_GP_KEYS.has(field.key)) {
      insurerAndGp.push(field);
    } else if (ALERTS_ALLERGIES_KEYS.has(field.key)) {
      alertsAndAllergies.push(field);
    } else {
      healthAndNotes.push(field);
    }
  }

  return { insurerAndGp, alertsAndAllergies, healthAndNotes, custom };
}

export type HealthFailureKey =
  | 'health_record_conflict'
  | 'health_record_invalid'
  | 'health_record_not_filled'
  | 'health_record_attachments_disabled'
  | 'health_record_attachments_limit'
  | 'file_missing'
  | 'file_too_large'
  | 'file_type_not_allowed'
  | 'unexpected';

const KNOWN_FAILURES = new Set<HealthFailureKey>([
  'health_record_conflict',
  'health_record_invalid',
  'health_record_not_filled',
  'health_record_attachments_disabled',
  'health_record_attachments_limit',
  'file_missing',
  'file_too_large',
  'file_type_not_allowed',
]);

export function healthFailureKeyOf(error: unknown): HealthFailureKey {
  if (error instanceof HttpError && error.code !== undefined && KNOWN_FAILURES.has(error.code as HealthFailureKey)) {
    return error.code as HealthFailureKey;
  }

  return 'unexpected';
}
