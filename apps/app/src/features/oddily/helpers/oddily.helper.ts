import {
  ODDIL_ERROR_CODES,
  type Oddil,
  type OddilBoard,
  type OddilErrorCode,
  type OddilParticipant,
} from '@repo/schema/oddily';

import { HttpError } from '@/lib/api';
import { readErrorResponse } from '@/lib/api/error-response.helper';

export const UNASSIGNED_COLUMN_ID = '__unassigned__';

const DRAG_MIME = 'application/x-campie-oddil-drag';

export type BoardDragPayload =
  | { readonly kind: 'participant'; readonly participantId: string }
  | { readonly kind: 'column'; readonly oddilId: string };

export interface BoardIndex {
  readonly participantById: ReadonlyMap<string, OddilParticipant>;
  readonly oddilById: ReadonlyMap<string, Oddil>;
  readonly unassigned: readonly OddilParticipant[];
  readonly membersByOddilId: ReadonlyMap<string, readonly OddilParticipant[]>;
  readonly siblingRegistrationIds: ReadonlySet<string>;
}

export function buildBoardIndex(board: OddilBoard): BoardIndex {
  const participantById = new Map<string, OddilParticipant>();
  const oddilById = new Map<string, Oddil>();
  const unassigned: OddilParticipant[] = [];
  const membersByOddilId = new Map<string, OddilParticipant[]>();
  const registrationCounts = new Map<string, number>();

  for (const oddil of board.oddily) {
    oddilById.set(oddil.id, oddil);
    membersByOddilId.set(oddil.id, []);
  }

  for (const participant of board.participants) {
    participantById.set(participant.id, participant);
    registrationCounts.set(participant.registrationId, (registrationCounts.get(participant.registrationId) ?? 0) + 1);

    if (participant.oddilId === null) {
      unassigned.push(participant);
    } else {
      const bucket = membersByOddilId.get(participant.oddilId);

      if (bucket === undefined) {
        unassigned.push(participant);
      } else {
        bucket.push(participant);
      }
    }
  }

  const siblingRegistrationIds = new Set<string>();

  for (const [registrationId, count] of registrationCounts) {
    if (count > 1) {
      siblingRegistrationIds.add(registrationId);
    }
  }

  return {
    participantById,
    oddilById,
    unassigned,
    membersByOddilId,
    siblingRegistrationIds,
  };
}

export function oddilIdToSelectValue(oddilId: string | null): string {
  return oddilId ?? UNASSIGNED_COLUMN_ID;
}

export function selectValueToOddilId(value: string): string | null {
  return value === UNASSIGNED_COLUMN_ID ? null : value;
}

export function normalizeSearchText(value: string): string {
  return value.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().trim();
}

export function matchesParticipantSearch(participant: OddilParticipant, rawQuery: string): boolean {
  const query = normalizeSearchText(rawQuery);

  if (query === '') {
    return true;
  }

  const haystack = normalizeSearchText(`${participant.firstName} ${participant.lastName}`);

  return query.split(/\s+/).every((word) => haystack.includes(word));
}

export function readOddilErrorCode(error: unknown): OddilErrorCode | null {
  if (!(error instanceof HttpError)) {
    return null;
  }

  const code = readErrorResponse(error.details)?.code;

  return code === undefined ? null : (ODDIL_ERROR_CODES.find((known) => known === code) ?? null);
}

export function writeDragPayload(dataTransfer: DataTransfer, payload: BoardDragPayload): void {
  dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
  dataTransfer.effectAllowed = 'move';
}

export function readDragPayload(dataTransfer: DataTransfer): BoardDragPayload | null {
  const raw = dataTransfer.getData(DRAG_MIME);

  if (raw === '') {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (typeof parsed !== 'object' || parsed === null || !('kind' in parsed)) {
      return null;
    }

    if (
      parsed.kind === 'participant' &&
      'participantId' in parsed &&
      typeof parsed.participantId === 'string' &&
      parsed.participantId !== ''
    ) {
      return { kind: 'participant', participantId: parsed.participantId };
    }

    if (
      parsed.kind === 'column' &&
      'oddilId' in parsed &&
      typeof parsed.oddilId === 'string' &&
      parsed.oddilId !== ''
    ) {
      return { kind: 'column', oddilId: parsed.oddilId };
    }

    return null;
  } catch {
    return null;
  }
}

export function reorderIds(ids: readonly string[], fromId: string, toId: string): string[] | null {
  const fromIndex = ids.indexOf(fromId);
  const toIndex = ids.indexOf(toId);

  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
    return null;
  }

  const next = [...ids];
  const [moved] = next.splice(fromIndex, 1);

  if (moved === undefined) {
    return null;
  }

  next.splice(toIndex, 0, moved);

  return next;
}
