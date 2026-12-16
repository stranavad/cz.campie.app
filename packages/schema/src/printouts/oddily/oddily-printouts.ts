import { calculateOddilStats, type OddilStats, type ParticipantGender } from '@repo/schema/oddily';

// Landscape A4 fits up to 6 Oddíl columns comfortably; Turnusy with more Oddíly wrap onto additional pages.
export const MAX_ODDILY_PER_PAGE = 6;

// Hard upper bound on daily attendance/scoring columns so abnormally long Turnusy cannot break the A4 grid.
export const MAX_TURNUS_GRID_DAYS = 31;

const CZECH_WEEKDAYS = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'] as const;

export interface TurnusDateColumn {
  readonly date: string;
  readonly shortDate: string;
  readonly weekday: string;
}

export interface OddilPrintoutGroupInput {
  readonly id: string;
  readonly name: string;
  readonly vedouciNames: readonly string[];
}

export interface OddilOverviewParticipantInput {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly gender: ParticipantGender | null;
  readonly ageOnStart: number | null;
  readonly oddilId: string | null;
}

export interface OddilOverviewColumn {
  readonly id: string;
  readonly name: string;
  readonly vedouciNames: readonly string[];
  readonly stats: OddilStats;
  readonly participants: readonly {
    readonly id: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly gender: ParticipantGender | null;
    readonly ageOnStart: number | null;
  }[];
}

export interface OddilyOverviewModel {
  readonly pages: readonly (readonly OddilOverviewColumn[])[];
  readonly unassigned: readonly {
    readonly id: string;
    readonly firstName: string;
    readonly lastName: string;
  }[];
}

export interface KartaOddiluParticipantInput {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly ageOnStart: number | null;
  readonly oddilId: string | null;
  readonly nefotit: boolean;
  readonly guardianPhone: string | null;
}

export interface KartaOddiluRow {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly ageOnStart: number | null;
  readonly nefotit: boolean;
  readonly guardianPhone: string | null;
}

export interface KartaOddiluSheet {
  readonly id: string;
  readonly name: string;
  readonly vedouciNames: readonly string[];
  readonly participants: readonly KartaOddiluRow[];
}

export interface KartaOddiluModel {
  readonly includeGuardianPhones: boolean;
  readonly days: readonly TurnusDateColumn[];
  readonly sheets: readonly KartaOddiluSheet[];
}

function sortParticipants<T extends { readonly id: string; readonly firstName: string; readonly lastName: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (one, other) =>
      one.lastName.localeCompare(other.lastName, 'cs') ||
      one.firstName.localeCompare(other.firstName, 'cs') ||
      one.id.localeCompare(other.id),
  );
}

/**
 * Split ordered Oddíly into pages of at most `perPage` columns so landscape A4 sheets never squash >6 Oddíly.
 * @param items ordered Oddíly
 * @param perPage maximum columns per page (default 6)
 */
export function chunkOddilyPages<T>(items: readonly T[], perPage = MAX_ODDILY_PER_PAGE): readonly (readonly T[])[] {
  if (items.length === 0) {
    return [];
  }

  const pages: T[][] = [];

  for (let index = 0; index < items.length; index += perPage) {
    pages.push(items.slice(index, index + perPage));
  }

  return pages;
}

/**
 * Build inclusive daily calendar columns across a Turnus's start and end dates (`YYYY-MM-DD`), capped at
 * `MAX_TURNUS_GRID_DAYS`.
 * @param startDate Turnus start date (`YYYY-MM-DD`)
 * @param endDate Turnus end date (`YYYY-MM-DD`)
 */
export function turnusDateColumns(startDate: string, endDate: string): readonly TurnusDateColumn[] {
  const [startYear, startMonth, startDay] = startDate.split('-').map(Number);
  const [endYear, endMonth, endDay] = endDate.split('-').map(Number);

  if (
    startYear === undefined ||
    startMonth === undefined ||
    startDay === undefined ||
    endYear === undefined ||
    endMonth === undefined ||
    endDay === undefined
  ) {
    return [];
  }

  const startMs = Date.UTC(startYear, startMonth - 1, startDay);
  const endMs = Date.UTC(endYear, endMonth - 1, endDay);

  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return [];
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const columns: TurnusDateColumn[] = [];

  for (let ms = startMs; ms <= endMs && columns.length < MAX_TURNUS_GRID_DAYS; ms += dayMs) {
    const current = new Date(ms);
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth() + 1;
    const day = current.getUTCDate();
    const weekday = CZECH_WEEKDAYS[current.getUTCDay()] ?? '';

    columns.push({
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      shortDate: `${day}. ${month}.`,
      weekday,
    });
  }

  return columns;
}

/**
 * Shape Oddíly in board order with assigned Vedoucí, stats and Czech-sorted active Participants, wrapped into
 * multi-row pages of at most 6 Oddíly.
 * @param oddily ordered Oddíly with assigned Vedoucí names
 * @param participants active Registered Participants of the Turnus
 */
export function buildOddilyOverview(
  oddily: readonly OddilPrintoutGroupInput[],
  participants: readonly OddilOverviewParticipantInput[],
): OddilyOverviewModel {
  const validIds = new Set(oddily.map(({ id }) => id));
  const byOddil = new Map<string, OddilOverviewParticipantInput[]>();
  const unassigned: OddilOverviewParticipantInput[] = [];

  for (const participant of participants) {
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

  const columns: OddilOverviewColumn[] = oddily.map((oddil) => {
    const members = sortParticipants(byOddil.get(oddil.id) ?? []);

    return {
      id: oddil.id,
      name: oddil.name,
      vedouciNames: oddil.vedouciNames,
      stats: calculateOddilStats(members),
      participants: members.map(({ id, firstName, lastName, gender, ageOnStart }) => ({
        id,
        firstName,
        lastName,
        gender,
        ageOnStart,
      })),
    };
  });

  return {
    pages: chunkOddilyPages(columns, MAX_ODDILY_PER_PAGE),
    unassigned: sortParticipants(unassigned).map(({ id, firstName, lastName }) => ({ id, firstName, lastName })),
  };
}

/**
 * Shape one A4 sheet per Oddíl with Czech-sorted active Participants, non-clinical Nefotit flags, daily
 * Turnus date grid, and Guardian phones strictly omitted unless `includeGuardianPhones` is true.
 * @param input Oddíly, active Participants, Turnus dates and permission-derived phone toggle
 */
export function buildKartaOddilu(input: {
  readonly oddily: readonly OddilPrintoutGroupInput[];
  readonly participants: readonly KartaOddiluParticipantInput[];
  readonly startDate: string;
  readonly endDate: string;
  readonly includeGuardianPhones: boolean;
}): KartaOddiluModel {
  const byOddil = new Map<string, KartaOddiluParticipantInput[]>();

  for (const participant of input.participants) {
    if (participant.oddilId === null) {
      continue;
    }

    const bucket = byOddil.get(participant.oddilId);

    if (bucket === undefined) {
      byOddil.set(participant.oddilId, [participant]);
    } else {
      bucket.push(participant);
    }
  }

  const sheets: KartaOddiluSheet[] = input.oddily.map((oddil) => ({
    id: oddil.id,
    name: oddil.name,
    vedouciNames: oddil.vedouciNames,
    participants: sortParticipants(byOddil.get(oddil.id) ?? []).map((participant) => ({
      id: participant.id,
      firstName: participant.firstName,
      lastName: participant.lastName,
      ageOnStart: participant.ageOnStart,
      nefotit: participant.nefotit,
      guardianPhone: input.includeGuardianPhones ? participant.guardianPhone : null,
    })),
  }));

  return {
    includeGuardianPhones: input.includeGuardianPhones,
    days: turnusDateColumns(input.startDate, input.endDate),
    sheets,
  };
}
