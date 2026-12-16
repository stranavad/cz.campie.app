import type { ParticipantStatus } from '@repo/schema/registrations';
import { daysBetween, pragueDateOf } from '@repo/schema/shared';

export type PortalTurnusPhase =
  | { readonly kind: 'upcoming' }
  | { readonly kind: 'in_progress'; readonly day: number; readonly totalDays: number }
  | { readonly kind: 'past' };

export interface CampTimeProgress {
  readonly day: number;
  readonly totalDays: number;
}

export interface PortalRegistrationPhaseInput {
  readonly turnus: { readonly startDate: string; readonly endDate: string };
  readonly participants: readonly { readonly status: ParticipantStatus }[];
}

export interface PortalRegistrationPartitionInput extends PortalRegistrationPhaseInput {
  readonly balance: number;
}

export interface PartitionedPortalRegistrations<T extends PortalRegistrationPartitionInput> {
  readonly active: readonly T[];
  readonly archived: readonly T[];
}

/**
 * Determine whether a Turnus is upcoming, currently in progress (with 1-based day progress),
 * or past according to the Europe/Prague calendar date of `now`.
 * @param turnus Turnus start and end calendar dates (YYYY-MM-DD, Europe/Prague)
 * @param now current instant
 */
export function portalTurnusPhaseOf(
  turnus: { readonly startDate: string; readonly endDate: string },
  now: Date,
): PortalTurnusPhase {
  const today = pragueDateOf(now);

  if (today < turnus.startDate) {
    return { kind: 'upcoming' };
  }

  if (today > turnus.endDate) {
    return { kind: 'past' };
  }

  return {
    kind: 'in_progress',
    day: daysBetween(turnus.startDate, today) + 1,
    totalDays: Math.max(1, daysBetween(turnus.startDate, turnus.endDate) + 1),
  };
}

/**
 * Return the current Camp-time day progress for a Registration when its Turnus is running
 * in Europe/Prague and at least one Participant is not cancelled; otherwise null.
 * @param registration Registration with Turnus dates and Participant statuses
 * @param now current instant
 */
export function campTimeProgressOf(registration: PortalRegistrationPhaseInput, now: Date): CampTimeProgress | null {
  const phase = portalTurnusPhaseOf(registration.turnus, now);

  if (phase.kind !== 'in_progress') {
    return null;
  }

  const hasActiveParticipant = registration.participants.some(({ status }) => status !== 'cancelled');

  return hasActiveParticipant ? { day: phase.day, totalDays: phase.totalDays } : null;
}

/**
 * Partition guardian Registrations into active (currently running first, then upcoming and any
 * unsettled past Registrations with a non-zero balance) and archived (completed past-season
 * Turnusy whose endDate is before today in Europe/Prague with zero balance).
 * @param registrations the guardian's Registrations
 * @param now current instant
 */
export function partitionPortalRegistrations<T extends PortalRegistrationPartitionInput>(
  registrations: readonly T[],
  now: Date,
): PartitionedPortalRegistrations<T> {
  const inProgress: T[] = [];
  const otherActive: T[] = [];
  const archived: T[] = [];

  for (const registration of registrations) {
    const phase = portalTurnusPhaseOf(registration.turnus, now);

    if (phase.kind === 'past' && registration.balance === 0) {
      archived.push(registration);
    } else if (phase.kind === 'in_progress' && campTimeProgressOf(registration, now) !== null) {
      inProgress.push(registration);
    } else {
      otherActive.push(registration);
    }
  }

  return {
    active: [...inProgress, ...otherActive],
    archived,
  };
}
