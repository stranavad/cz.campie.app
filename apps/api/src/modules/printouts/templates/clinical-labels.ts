import type { AnswerValue } from '@repo/schema/form-engine';
import type {
  HealthRecordSource,
  HealthRecordStatus,
  HealthSwimmerLevel,
  TickRemovalStatus,
  TickSide,
} from '@repo/schema/health';
import type { ParticipantGender } from '@repo/schema/oddily';
import type { ClinicalAllergyKind } from '@repo/schema/printouts';

export const INSURER_LABELS: Readonly<Record<string, string>> = {
  '111': '111 - VZP',
  '201': '201 - VoZP',
  '205': '205 - ČPZP',
  '207': '207 - OZP',
  '209': '209 - ZPŠ',
  '211': '211 - ZPMV ČR',
  '213': '213 - RBP',
  other: 'Jiná',
};

export const SWIMMER_LABELS: Readonly<Record<HealthSwimmerLevel, string>> = {
  yes: 'Plavec',
  weak: 'Slabší plavec',
  no: 'Neplavec',
};

export const ALLERGY_KIND_LABELS: Readonly<Record<ClinicalAllergyKind, string>> = {
  food: 'Potraviny',
  insect: 'Hmyz',
  medication: 'Léky',
  other: 'Ostatní',
};

export const GENDER_LABELS: Readonly<Record<ParticipantGender, string>> = {
  boy: 'chlapec',
  girl: 'dívka',
};

export const TICK_SIDE_LABELS: Readonly<Record<TickSide, string>> = {
  front: 'Přední strana',
  back: 'Zadní strana',
};

export const TICK_REMOVAL_LABELS: Readonly<Record<TickRemovalStatus, string>> = {
  removed_whole: 'Vytaženo celé',
  head_left: 'Zůstala hlavička',
  to_doctor: 'K lékaři',
};

export function formatInsurerLabel(insurer: string | null): string {
  if (insurer === null) {
    return 'neuvedeno';
  }

  return INSURER_LABELS[insurer] ?? insurer;
}

export function formatHealthStatusLabel(status: HealthRecordStatus, source: HealthRecordSource | null): string {
  if (status === 'filled') {
    return source === 'paper' ? 'Na papíře' : 'Vyplněno';
  }

  if (status === 'in_progress') {
    return 'Rozpracováno';
  }

  return 'Nevyplněno';
}

export function formatMedicationAdminLabel(selfAdminister: boolean): string {
  return selfAdminister ? 'bere si sám' : 'podává zdravotník';
}

export function formatAnswerValue(value: AnswerValue): string {
  if (value === null) {
    return '-';
  }

  if (typeof value === 'boolean') {
    return value ? 'Ano' : 'Ne';
  }

  if (typeof value === 'number') {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.join(', ');
  }

  return value;
}
