import { OWN_BOARDING_PLACE_ID, UNSET_BOARDING_PLACE_ID } from '../printout/printouts.contracts.ts';

// Above 5 dynamic checklist items, landscape A4 switches to a single compact "Chybí" column so columns never overflow.
export const MAX_NASTUPNI_CHECKLIST_COLUMNS = 5;

export const OWN_TRANSPORT_LABEL = 'Vlastní doprava';
export const UNSET_TRANSPORT_LABEL = 'Neuvedeno';

export interface NastupniChecklistColumn {
  readonly key: string;
  readonly label: string;
}

export interface NastupniConfiguredPlace {
  readonly id: string;
  readonly label: string;
}

export interface NastupniParticipantInput {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly oddilName: string | null;
  readonly guardianName: string;
  readonly guardianPhone: string | null;
  readonly boardingPlaceId: string | null;
  readonly checklistDone: Readonly<Record<string, boolean>>;
}

export interface NastupniStatusCell {
  readonly key: string;
  readonly label: string;
  readonly done: boolean;
}

export interface NastupniRow {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly oddilName: string | null;
  readonly guardianName: string;
  readonly guardianPhone: string | null;
  readonly statuses: readonly NastupniStatusCell[];
  readonly missingLabels: readonly string[];
  readonly isComplete: boolean;
}

export interface NastupniBoardingGroup {
  readonly id: string;
  readonly label: string | null;
  readonly total: number;
  readonly completeCount: number;
  readonly participants: readonly NastupniRow[];
}

export interface NastupniListinaModel {
  readonly checklistMode: 'columns' | 'compact';
  readonly columns: readonly NastupniChecklistColumn[];
  readonly groups: readonly NastupniBoardingGroup[];
}

export interface BuildNastupniListinaInput {
  readonly transportEnabled: boolean;
  readonly configuredPlaces: readonly NastupniConfiguredPlace[];
  readonly boardingPlaceId: string | null;
  readonly columns: readonly NastupniChecklistColumn[];
  readonly participants: readonly NastupniParticipantInput[];
}

function sortBySurname<T extends { readonly id: string; readonly firstName: string; readonly lastName: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (one, other) =>
      one.lastName.localeCompare(other.lastName, 'cs') ||
      one.firstName.localeCompare(other.firstName, 'cs') ||
      one.id.localeCompare(other.id),
  );
}

function toRow(participant: NastupniParticipantInput, columns: readonly NastupniChecklistColumn[]): NastupniRow {
  const statuses: NastupniStatusCell[] = columns.map(({ key, label }) => ({
    key,
    label,
    done: participant.checklistDone[key] === true,
  }));
  const missingLabels = statuses.filter(({ done }) => !done).map(({ label }) => label);

  return {
    id: participant.id,
    firstName: participant.firstName,
    lastName: participant.lastName,
    oddilName: participant.oddilName,
    guardianName: participant.guardianName,
    guardianPhone: participant.guardianPhone,
    statuses,
    missingLabels,
    isComplete: missingLabels.length === 0,
  };
}

function toGroup(id: string, label: string | null, rows: readonly NastupniRow[]): NastupniBoardingGroup {
  return {
    id,
    label,
    total: rows.length,
    completeCount: rows.filter(({ isComplete }) => isComplete).length,
    participants: rows,
  };
}

function placeLabelOf(id: string, configuredById: ReadonlyMap<string, string>): string {
  if (id === OWN_BOARDING_PLACE_ID) {
    return OWN_TRANSPORT_LABEL;
  }

  if (id === UNSET_BOARDING_PLACE_ID) {
    return UNSET_TRANSPORT_LABEL;
  }

  return configuredById.get(id) ?? id;
}

/**
 * Shape active Registered Participants into Nástupní listina boarding-place groups with dynamic checklist
 * columns (up to 5 individual columns, switching automatically to a compact "Chybí" mode above 5).
 * @param input transport configuration, optional single-place filter, checklist columns and active Participants
 */
export function buildNastupniListina(input: BuildNastupniListinaInput): NastupniListinaModel {
  const checklistMode = input.columns.length <= MAX_NASTUPNI_CHECKLIST_COLUMNS ? 'columns' : 'compact';
  const sortedRows = sortBySurname(input.participants).map((participant) => toRow(participant, input.columns));

  if (!input.transportEnabled) {
    return {
      checklistMode,
      columns: input.columns,
      groups: [toGroup('all', null, sortedRows)],
    };
  }

  const configuredById = new Map(input.configuredPlaces.map(({ id, label }) => [id, label]));
  const buckets = new Map<string, NastupniRow[]>();

  for (const participant of sortBySurname(input.participants)) {
    const rawPlace = participant.boardingPlaceId?.trim() ?? '';
    const placeKey = rawPlace === '' ? UNSET_BOARDING_PLACE_ID : rawPlace;
    const row = toRow(participant, input.columns);
    const existing = buckets.get(placeKey);

    if (existing === undefined) {
      buckets.set(placeKey, [row]);
    } else {
      existing.push(row);
    }
  }

  if (input.boardingPlaceId !== null) {
    const label = placeLabelOf(input.boardingPlaceId, configuredById);

    return {
      checklistMode,
      columns: input.columns,
      groups: [toGroup(input.boardingPlaceId, label, buckets.get(input.boardingPlaceId) ?? [])],
    };
  }

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const addIfPresent = (id: string) => {
    if (!seen.has(id) && (buckets.get(id)?.length ?? 0) > 0) {
      seen.add(id);
      orderedIds.push(id);
    }
  };

  for (const place of input.configuredPlaces) {
    addIfPresent(place.id);
  }

  addIfPresent(OWN_BOARDING_PLACE_ID);

  for (const id of [...buckets.keys()].toSorted((a, b) => a.localeCompare(b, 'cs'))) {
    if (id !== UNSET_BOARDING_PLACE_ID) {
      addIfPresent(id);
    }
  }

  addIfPresent(UNSET_BOARDING_PLACE_ID);

  if (orderedIds.length === 0) {
    return {
      checklistMode,
      columns: input.columns,
      groups: [toGroup('all', null, [])],
    };
  }

  return {
    checklistMode,
    columns: input.columns,
    groups: orderedIds.map((id) => toGroup(id, placeLabelOf(id, configuredById), buckets.get(id) ?? [])),
  };
}
