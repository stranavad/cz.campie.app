import type { HealthLogActor, HealthLogTimelineEntry, ParticipantTickEntry } from '@repo/schema/health';

import { searchableText } from '@/features/health/helpers/health-triage.helper';
import { HttpError, NetworkError, TimeoutError } from '@/lib/api';

const KNOWN_LOG_FAILURES = [
  'health_incident_cancelled',
  'health_incident_stale',
  'health_incident_not_visible_to_guardians',
  'health_incident_guardian_description_required',
  'health_incident_notification_unavailable',
  'health_tick_cancelled',
  'health_log_id_conflict',
] as const;

type KnownLogFailure = (typeof KNOWN_LOG_FAILURES)[number];

export type HealthLogFailureKey = KnownLogFailure | 'network' | 'unexpected';

function isKnownLogFailure(code: string): code is KnownLogFailure {
  return KNOWN_LOG_FAILURES.some((known) => known === code);
}

export function isTransientSaveError(error: unknown): boolean {
  return (
    error instanceof NetworkError ||
    error instanceof TimeoutError ||
    (error instanceof HttpError && error.status >= 500)
  );
}

export function healthLogFailureKeyOf(error: unknown): HealthLogFailureKey {
  if (isTransientSaveError(error)) {
    return 'network';
  }

  if (error instanceof HttpError && error.code !== undefined && isKnownLogFailure(error.code)) {
    return error.code;
  }

  return 'unexpected';
}

export function matchesLogEntrySearch(entry: HealthLogTimelineEntry, query: string): boolean {
  const needle = searchableText(query);

  if (needle === '') {
    return true;
  }

  return searchableText(
    `${entry.participantFirstName} ${entry.participantLastName} ${entry.participantFirstName} ${entry.oddil?.name ?? ''}`,
  ).includes(needle);
}

export function formatHealthLogActor(actor: HealthLogActor | null): string | null {
  if (actor === null) {
    return null;
  }

  if (actor.firstName !== null && actor.lastName !== null) {
    return `${actor.firstName} ${actor.lastName}`;
  }

  return actor.email;
}

export function buildGuardianDraftFromIncident(description: string, procedure: string): string {
  const parts = [description.trim(), procedure.trim()].filter((part) => part !== '');

  return parts.join('\n\n');
}

// Because Tick sequence numbers are persisted sequentially per Participant (1, 2, 3...) and never shifted on
// soft-cancellation, any positive integer below an active Tick's sequenceNumber that is not among the
// Participant's active Ticks was soft-cancelled.
export function cancelledTickNumbersBefore(
  sequenceNumber: number,
  participantTicks: readonly ParticipantTickEntry[],
): number[] {
  if (sequenceNumber <= 1) {
    return [];
  }

  const activeNumbers = new Set(
    participantTicks.filter((tick) => tick.cancelledAt === null).map((tick) => tick.sequenceNumber),
  );
  const cancelled: number[] = [];

  for (let num = 1; num < sequenceNumber; num += 1) {
    if (!activeNumbers.has(num)) {
      cancelled.push(num);
    }
  }

  return cancelled;
}

export function nextTickSequenceNumber(participantTicks: readonly ParticipantTickEntry[]): number {
  let highest = 0;

  for (const tick of participantTicks) {
    if (tick.sequenceNumber > highest) {
      highest = tick.sequenceNumber;
    }
  }

  return highest + 1;
}
