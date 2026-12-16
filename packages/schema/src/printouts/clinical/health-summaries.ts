import type { HealthMedication, HealthRecordSource, HealthRecordStatus, HealthSwimmerLevel } from '@repo/schema/health';
import type { ParticipantGender } from '@repo/schema/oddily';

import { turnusDateColumns, type TurnusDateColumn } from '../oddily/oddily-printouts.ts';
import type { ClinicalPrintoutGroupBy } from '../printout/printouts.contracts.ts';

export const UNASSIGNED_ODDIL_LABEL = 'Nezařazení';

export const MEDICATION_TIME_SLOTS = ['R', 'P', 'V', 'N'] as const;

export type MedicationTimeSlot = (typeof MEDICATION_TIME_SLOTS)[number];

export type ClinicalAllergyKind = 'food' | 'insect' | 'medication' | 'other';

export interface ClinicalAllergyItem {
  readonly kind: ClinicalAllergyKind;
  readonly value: string;
}

export interface ClinicalAnswerEntry {
  readonly label: string;
  readonly value: string;
}

export interface ClinicalGuardianContact {
  readonly name: string;
  readonly phone: string | null;
}

export interface ClinicalOddilGroup {
  readonly id: string;
  readonly name: string;
}

export interface ClinicalOddilHandoutGroup {
  readonly id: string;
  readonly name: string;
  readonly vedouciNames: readonly string[];
}

export interface MedicHealthParticipantInput {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string | null;
  readonly ageOnStart: number | null;
  readonly oddilId: string | null;
  readonly oddilName: string | null;
  readonly birthNumber: string | null;
  readonly insurer: string | null;
  readonly gpName: string | null;
  readonly gpPhone: string | null;
  readonly guardians: readonly ClinicalGuardianContact[];
  readonly status: HealthRecordStatus;
  readonly source: HealthRecordSource | null;
  readonly cave: string | null;
  readonly hasEpipen: boolean;
  readonly allergiesFood: string | null;
  readonly allergiesInsect: string | null;
  readonly allergiesMedication: string | null;
  readonly allergiesOther: string | null;
  readonly dietRestrictions: string | null;
  readonly swimmer: HealthSwimmerLevel | null;
  readonly bedwetting: boolean | null;
  readonly chronicConditions: string | null;
  readonly psychologicalNotes: string | null;
  readonly additionalInfo: string | null;
  readonly medications: readonly HealthMedication[];
  readonly customAnswers: readonly ClinicalAnswerEntry[];
  readonly registrationHealthNote: string | null;
  readonly registrationOtherHealthAnswers: readonly ClinicalAnswerEntry[];
}

export interface MedicCriticalRow {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly oddilName: string | null;
  readonly hasCave: boolean;
  readonly cave: string | null;
  readonly hasEpipen: boolean;
  readonly allergies: readonly ClinicalAllergyItem[];
  readonly medications: readonly HealthMedication[];
  readonly dietRestrictions: string | null;
  readonly isNonSwimmer: boolean;
  readonly status: HealthRecordStatus;
  readonly source: HealthRecordSource | null;
}

export interface MedicHealthCard {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string | null;
  readonly ageOnStart: number | null;
  readonly oddilName: string | null;
  readonly birthNumber: string | null;
  readonly insurer: string | null;
  readonly gpName: string | null;
  readonly gpPhone: string | null;
  readonly guardians: readonly ClinicalGuardianContact[];
  readonly status: HealthRecordStatus;
  readonly source: HealthRecordSource | null;
  readonly cave: string | null;
  readonly hasEpipen: boolean;
  readonly allergies: readonly ClinicalAllergyItem[];
  readonly dietRestrictions: string | null;
  readonly swimmer: HealthSwimmerLevel | null;
  readonly bedwetting: boolean | null;
  readonly chronicConditions: string | null;
  readonly psychologicalNotes: string | null;
  readonly additionalInfo: string | null;
  readonly medications: readonly HealthMedication[];
  readonly customAnswers: readonly ClinicalAnswerEntry[];
  readonly registrationHealthNote: string | null;
  readonly registrationOtherHealthAnswers: readonly ClinicalAnswerEntry[];
}

export interface MedicHealthSection {
  readonly id: string;
  readonly title: string | null;
  readonly participants: readonly MedicHealthCard[];
}

export interface MedicHealthSummaryStats {
  readonly total: number;
  readonly filledDigital: number;
  readonly filledPaper: number;
  readonly inProgress: number;
  readonly notDone: number;
}

export interface MedicHealthSummaryModel {
  readonly groupBy: ClinicalPrintoutGroupBy;
  readonly stats: MedicHealthSummaryStats;
  readonly criticalRows: readonly MedicCriticalRow[];
  readonly sections: readonly MedicHealthSection[];
}

// Privacy-minimized Oddíl leader health handout input: structurally excludes rodné číslo, insurer, GP,
// addresses, Guardian contacts, and Oddíly module notes.
export interface OddilHealthParticipantInput {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly gender: ParticipantGender | null;
  readonly birthDate: string | null;
  readonly ageOnStart: number | null;
  readonly oddilId: string | null;
  readonly status: HealthRecordStatus;
  readonly source: HealthRecordSource | null;
  readonly cave: string | null;
  readonly hasEpipen: boolean;
  readonly allergiesFood: string | null;
  readonly allergiesInsect: string | null;
  readonly allergiesMedication: string | null;
  readonly allergiesOther: string | null;
  readonly dietRestrictions: string | null;
  readonly swimmer: HealthSwimmerLevel | null;
  readonly bedwetting: boolean | null;
  readonly medications: readonly HealthMedication[];
  readonly chronicConditions: string | null;
  readonly psychologicalNotes: string | null;
  readonly additionalInfo: string | null;
  readonly registrationHealthNote: string | null;
}

export interface OddilHealthHandoutParticipant {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly gender: ParticipantGender | null;
  readonly birthDate: string | null;
  readonly ageOnStart: number | null;
  readonly status: HealthRecordStatus;
  readonly source: HealthRecordSource | null;
  readonly cave: string | null;
  readonly hasEpipen: boolean;
  readonly allergies: readonly ClinicalAllergyItem[];
  readonly dietRestrictions: string | null;
  readonly swimmer: HealthSwimmerLevel | null;
  readonly bedwetting: boolean | null;
  readonly medications: readonly HealthMedication[];
  readonly chronicConditions: string | null;
  readonly psychologicalNotes: string | null;
  readonly additionalInfo: string | null;
  readonly registrationHealthNote: string | null;
}

export interface OddilHealthHandoutSheet {
  readonly id: string;
  readonly name: string;
  readonly vedouciNames: readonly string[];
  readonly participants: readonly OddilHealthHandoutParticipant[];
}

export interface OddilHealthHandoutModel {
  readonly sheets: readonly OddilHealthHandoutSheet[];
}

export interface MedicationScheduleParticipantInput {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly oddilId: string | null;
  readonly oddilName: string | null;
  readonly medications: readonly HealthMedication[];
}

export interface MedicationScheduleRow {
  readonly participantId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly oddilName: string | null;
  readonly medication: HealthMedication;
}

export interface MedicationScheduleSection {
  readonly id: string;
  readonly title: string | null;
  readonly rows: readonly MedicationScheduleRow[];
}

export interface MedicationScheduleModel {
  readonly groupBy: ClinicalPrintoutGroupBy;
  readonly days: readonly TurnusDateColumn[];
  readonly participantCount: number;
  readonly medicationCount: number;
  readonly sections: readonly MedicationScheduleSection[];
}

function cleanText(value: string | null): string | null {
  if (value === null) {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
}

function collectAllergies(input: {
  readonly allergiesFood: string | null;
  readonly allergiesInsect: string | null;
  readonly allergiesMedication: string | null;
  readonly allergiesOther: string | null;
}): ClinicalAllergyItem[] {
  const entries: [ClinicalAllergyKind, string | null][] = [
    ['food', cleanText(input.allergiesFood)],
    ['insect', cleanText(input.allergiesInsect)],
    ['medication', cleanText(input.allergiesMedication)],
    ['other', cleanText(input.allergiesOther)],
  ];

  return entries.flatMap(([kind, value]) => (value === null ? [] : [{ kind, value }]));
}

function sortByCzechName<T extends { readonly id: string; readonly firstName: string; readonly lastName: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (one, other) =>
      one.lastName.localeCompare(other.lastName, 'cs') ||
      one.firstName.localeCompare(other.firstName, 'cs') ||
      one.id.localeCompare(other.id),
  );
}

function criticalSeverityRank(row: MedicCriticalRow): number {
  if (row.hasEpipen || row.hasCave) {
    return 0;
  }

  if (row.allergies.length > 0 || row.medications.length > 0 || row.dietRestrictions !== null) {
    return 1;
  }

  return 2;
}

/**
 * Shape Zdravotní přehled pro zdravotníka: Page 1 critical alerts (always including hasEpipen even when cave
 * is empty, plus CAVE, allergies, medications, diet restrictions, non-swimmers, and record completion counts)
 * followed by full per-Participant health cards ordered alphabetically or grouped by Oddíl.
 * @param input Turnus Oddíly, grouping mode and active Registered Participants with decrypted health data
 */
export function buildMedicHealthSummary(input: {
  readonly oddilyEnabled: boolean;
  readonly oddily: readonly ClinicalOddilGroup[];
  readonly groupBy: ClinicalPrintoutGroupBy;
  readonly participants: readonly MedicHealthParticipantInput[];
}): MedicHealthSummaryModel {
  const effectiveGroupBy: ClinicalPrintoutGroupBy =
    input.groupBy === 'oddil' && input.oddilyEnabled ? 'oddil' : 'alphabetical';
  let filledDigital = 0;
  let filledPaper = 0;
  let inProgress = 0;
  let notDone = 0;

  const cardsById = new Map<string, MedicHealthCard>();
  const criticalRows: MedicCriticalRow[] = [];

  for (const participant of input.participants) {
    if (participant.status === 'filled') {
      if (participant.source === 'paper') {
        filledPaper += 1;
      } else {
        filledDigital += 1;
      }
    } else if (participant.status === 'in_progress') {
      inProgress += 1;
    } else {
      notDone += 1;
    }

    const cave = cleanText(participant.cave);
    const allergies = collectAllergies(participant);
    const dietRestrictions = cleanText(participant.dietRestrictions);
    const isNonSwimmer = participant.swimmer === 'no';
    const card: MedicHealthCard = {
      id: participant.id,
      firstName: participant.firstName,
      lastName: participant.lastName,
      birthDate: participant.birthDate,
      ageOnStart: participant.ageOnStart,
      oddilName: participant.oddilName,
      birthNumber: cleanText(participant.birthNumber),
      insurer: cleanText(participant.insurer),
      gpName: cleanText(participant.gpName),
      gpPhone: cleanText(participant.gpPhone),
      guardians: participant.guardians,
      status: participant.status,
      source: participant.source,
      cave,
      hasEpipen: participant.hasEpipen,
      allergies,
      dietRestrictions,
      swimmer: participant.swimmer,
      bedwetting: participant.bedwetting,
      chronicConditions: cleanText(participant.chronicConditions),
      psychologicalNotes: cleanText(participant.psychologicalNotes),
      additionalInfo: cleanText(participant.additionalInfo),
      medications: participant.medications,
      customAnswers: participant.customAnswers,
      registrationHealthNote: cleanText(participant.registrationHealthNote),
      registrationOtherHealthAnswers: participant.registrationOtherHealthAnswers,
    };

    cardsById.set(participant.id, card);

    if (
      cave !== null ||
      participant.hasEpipen ||
      allergies.length > 0 ||
      participant.medications.length > 0 ||
      dietRestrictions !== null ||
      isNonSwimmer
    ) {
      criticalRows.push({
        id: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        oddilName: participant.oddilName,
        hasCave: cave !== null,
        cave,
        hasEpipen: participant.hasEpipen,
        allergies,
        medications: participant.medications,
        dietRestrictions,
        isNonSwimmer,
        status: participant.status,
        source: participant.source,
      });
    }
  }

  criticalRows.sort(
    (one, other) =>
      criticalSeverityRank(one) - criticalSeverityRank(other) ||
      one.lastName.localeCompare(other.lastName, 'cs') ||
      one.firstName.localeCompare(other.firstName, 'cs') ||
      one.id.localeCompare(other.id),
  );

  let sections: MedicHealthSection[];

  if (effectiveGroupBy === 'oddil') {
    const validIds = new Set(input.oddily.map(({ id }) => id));
    const byOddil = new Map<string, MedicHealthParticipantInput[]>();
    const unassigned: MedicHealthParticipantInput[] = [];

    for (const participant of input.participants) {
      if (participant.oddilId === null || !validIds.has(participant.oddilId)) {
        unassigned.push(participant);
        continue;
      }

      const bucket = byOddil.get(participant.oddilId);

      if (bucket === undefined) {
        byOddil.set(participant.oddilId, [participant]);
      } else {
        bucket.push(participant);
      }
    }

    sections = input.oddily.map((oddil) => ({
      id: oddil.id,
      title: oddil.name,
      participants: sortByCzechName(byOddil.get(oddil.id) ?? []).flatMap(({ id }) => {
        const card = cardsById.get(id);

        return card === undefined ? [] : [card];
      }),
    }));

    if (unassigned.length > 0) {
      sections.push({
        id: 'unassigned',
        title: UNASSIGNED_ODDIL_LABEL,
        participants: sortByCzechName(unassigned).flatMap(({ id }) => {
          const card = cardsById.get(id);

          return card === undefined ? [] : [card];
        }),
      });
    }
  } else {
    sections = [
      {
        id: 'all',
        title: null,
        participants: sortByCzechName(input.participants).flatMap(({ id }) => {
          const card = cardsById.get(id);

          return card === undefined ? [] : [card];
        }),
      },
    ];
  }

  return {
    groupBy: effectiveGroupBy,
    stats: {
      total: input.participants.length,
      filledDigital,
      filledPaper,
      inProgress,
      notDone,
    },
    criticalRows,
    sections,
  };
}

/**
 * Shape privacy-minimized Zdravotní přehled pro vedoucí oddílů: one section per Oddíl in board order (plus an
 * Unassigned section only when unassigned active Participants exist), containing strictly clinical leader-relevant
 * fields and structurally excluding rodné číslo, insurer, GP, addresses, Guardian contacts and Oddíly notes.
 * @param input Turnus Oddíly and active Registered Participants with minimized clinical data
 */
export function buildOddilHealthHandout(input: {
  readonly oddily: readonly ClinicalOddilHandoutGroup[];
  readonly participants: readonly OddilHealthParticipantInput[];
}): OddilHealthHandoutModel {
  const validIds = new Set(input.oddily.map(({ id }) => id));
  const byOddil = new Map<string, OddilHealthParticipantInput[]>();
  const unassigned: OddilHealthParticipantInput[] = [];

  for (const participant of input.participants) {
    if (participant.oddilId === null || !validIds.has(participant.oddilId)) {
      unassigned.push(participant);
      continue;
    }

    const bucket = byOddil.get(participant.oddilId);

    if (bucket === undefined) {
      byOddil.set(participant.oddilId, [participant]);
    } else {
      bucket.push(participant);
    }
  }

  const toItem = (participant: OddilHealthParticipantInput): OddilHealthHandoutParticipant => ({
    id: participant.id,
    firstName: participant.firstName,
    lastName: participant.lastName,
    gender: participant.gender,
    birthDate: participant.birthDate,
    ageOnStart: participant.ageOnStart,
    status: participant.status,
    source: participant.source,
    cave: cleanText(participant.cave),
    hasEpipen: participant.hasEpipen,
    allergies: collectAllergies(participant),
    dietRestrictions: cleanText(participant.dietRestrictions),
    swimmer: participant.swimmer,
    bedwetting: participant.bedwetting,
    medications: participant.medications,
    chronicConditions: cleanText(participant.chronicConditions),
    psychologicalNotes: cleanText(participant.psychologicalNotes),
    additionalInfo: cleanText(participant.additionalInfo),
    registrationHealthNote: cleanText(participant.registrationHealthNote),
  });

  const sheets: OddilHealthHandoutSheet[] = input.oddily.map((oddil) => ({
    id: oddil.id,
    name: oddil.name,
    vedouciNames: oddil.vedouciNames,
    participants: sortByCzechName(byOddil.get(oddil.id) ?? []).map(toItem),
  }));

  if (unassigned.length > 0) {
    sheets.push({
      id: 'unassigned',
      name: UNASSIGNED_ODDIL_LABEL,
      vedouciNames: [],
      participants: sortByCzechName(unassigned).map(toItem),
    });
  }

  return { sheets };
}

/**
 * Shape landscape A4 Rozpis podávání léků: strictly Registered Participants with at least one medication where
 * `selfAdminister === false`, grouped alphabetically or by Oddíl, with daily Turnus columns.
 * @param input Turnus dates, Oddíly, grouping mode and active Registered Participants with medications
 */
export function buildMedicationSchedule(input: {
  readonly oddilyEnabled: boolean;
  readonly oddily: readonly ClinicalOddilGroup[];
  readonly groupBy: ClinicalPrintoutGroupBy;
  readonly startDate: string;
  readonly endDate: string;
  readonly participants: readonly MedicationScheduleParticipantInput[];
}): MedicationScheduleModel {
  const effectiveGroupBy: ClinicalPrintoutGroupBy =
    input.groupBy === 'oddil' && input.oddilyEnabled ? 'oddil' : 'alphabetical';

  const eligible = input.participants.flatMap((participant) => {
    const medicMeds = participant.medications.filter((medication) => !medication.selfAdminister);

    return medicMeds.length === 0 ? [] : [{ ...participant, medications: medicMeds }];
  });

  const toRows = (items: readonly (typeof eligible)[number][]): MedicationScheduleRow[] =>
    sortByCzechName(items).flatMap((participant) =>
      participant.medications.map((medication) => ({
        participantId: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        oddilName: participant.oddilName,
        medication,
      })),
    );

  let sections: MedicationScheduleSection[];

  if (effectiveGroupBy === 'oddil') {
    const validIds = new Set(input.oddily.map(({ id }) => id));
    const byOddil = new Map<string, (typeof eligible)[number][]>();
    const unassigned: (typeof eligible)[number][] = [];

    for (const participant of eligible) {
      if (participant.oddilId === null || !validIds.has(participant.oddilId)) {
        unassigned.push(participant);
        continue;
      }

      const bucket = byOddil.get(participant.oddilId);

      if (bucket === undefined) {
        byOddil.set(participant.oddilId, [participant]);
      } else {
        bucket.push(participant);
      }
    }

    sections = input.oddily.flatMap((oddil) => {
      const rows = toRows(byOddil.get(oddil.id) ?? []);

      return rows.length === 0 ? [] : [{ id: oddil.id, title: oddil.name, rows }];
    });

    const unassignedRows = toRows(unassigned);

    if (unassignedRows.length > 0) {
      sections.push({ id: 'unassigned', title: UNASSIGNED_ODDIL_LABEL, rows: unassignedRows });
    }
  } else {
    const rows = toRows(eligible);

    sections = rows.length === 0 ? [] : [{ id: 'all', title: null, rows }];
  }

  return {
    groupBy: effectiveGroupBy,
    days: turnusDateColumns(input.startDate, input.endDate),
    participantCount: eligible.length,
    medicationCount: eligible.reduce((total, participant) => total + participant.medications.length, 0),
    sections,
  };
}
