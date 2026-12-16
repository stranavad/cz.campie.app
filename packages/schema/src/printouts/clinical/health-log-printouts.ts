import type { TickRemovalStatus, TickSide } from '@repo/schema/health';

export interface HealthLogPrintoutIncidentInput {
  readonly id: string;
  readonly participantId: string;
  readonly participantFirstName: string;
  readonly participantLastName: string;
  readonly oddilName: string | null;
  readonly occurredAt: string;
  readonly description: string;
  readonly procedure: string;
  readonly signature: string;
  readonly revisionCount: number;
  readonly visibleToGuardians: boolean;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly createdAt: string;
}

export interface HealthLogPrintoutTickInput {
  readonly id: string;
  readonly participantId: string;
  readonly participantFirstName: string;
  readonly participantLastName: string;
  readonly oddilName: string | null;
  readonly sequenceNumber: number;
  readonly side: TickSide;
  readonly removalStatus: TickRemovalStatus;
  readonly foundAt: string;
  readonly note: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly createdAt: string;
}

export type HealthLogPrintoutEntry =
  | ({ readonly kind: 'incident' } & HealthLogPrintoutIncidentInput)
  | ({ readonly kind: 'tick' } & HealthLogPrintoutTickInput);

export interface HealthLogPrintoutSummary {
  readonly activeIncidents: number;
  readonly activeTicks: number;
  readonly cancelledIncidents: number;
  readonly cancelledTicks: number;
}

export interface HealthLogPrintoutModel {
  readonly includeCancelled: boolean;
  readonly summary: HealthLogPrintoutSummary;
  readonly activeEntries: readonly HealthLogPrintoutEntry[];
  readonly cancelledEntries: readonly HealthLogPrintoutEntry[];
}

export interface TickDepartureSlipTickInput {
  readonly id: string;
  readonly sequenceNumber: number;
  readonly side: TickSide;
  readonly xPct: number;
  readonly yPct: number;
  readonly removalStatus: TickRemovalStatus;
  readonly foundAt: string;
  readonly cancelledAt: string | null;
}

export interface TickDepartureSlipTick {
  readonly id: string;
  readonly sequenceNumber: number;
  readonly side: TickSide;
  readonly xPct: number;
  readonly yPct: number;
  readonly removalStatus: TickRemovalStatus;
  readonly foundAt: string;
}

export interface TickDepartureSlipModel {
  readonly participant: {
    readonly id: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly birthDate: string | null;
    readonly oddilName: string | null;
  };
  readonly activeTicks: readonly TickDepartureSlipTick[];
  readonly frontTicks: readonly TickDepartureSlipTick[];
  readonly backTicks: readonly TickDepartureSlipTick[];
}

function entryTimestamp(entry: HealthLogPrintoutEntry): string {
  return entry.kind === 'incident' ? entry.occurredAt : entry.foundAt;
}

function compareChronological(one: HealthLogPrintoutEntry, other: HealthLogPrintoutEntry): number {
  return (
    entryTimestamp(one).localeCompare(entryTimestamp(other)) ||
    one.createdAt.localeCompare(other.createdAt) ||
    one.id.localeCompare(other.id)
  );
}

/**
 * Build chronological (oldest-first) Zdravotnický deník turnusu merging decrypted Health incidents and Ticks,
 * separating soft-cancelled entries into the optional storno appendix.
 * @param input decrypted Turnus incidents, Ticks and whether to include the storno appendix
 */
export function buildHealthLogPrintout(input: {
  readonly includeCancelled: boolean;
  readonly incidents: readonly HealthLogPrintoutIncidentInput[];
  readonly ticks: readonly HealthLogPrintoutTickInput[];
}): HealthLogPrintoutModel {
  const activeIncidents = input.incidents.filter(({ cancelledAt }) => cancelledAt === null);
  const cancelledIncidents = input.incidents.filter(({ cancelledAt }) => cancelledAt !== null);
  const activeTicks = input.ticks.filter(({ cancelledAt }) => cancelledAt === null);
  const cancelledTicks = input.ticks.filter(({ cancelledAt }) => cancelledAt !== null);

  const activeEntries: HealthLogPrintoutEntry[] = [
    ...activeIncidents.map((incident) => ({ kind: 'incident' as const, ...incident })),
    ...activeTicks.map((tick) => ({ kind: 'tick' as const, ...tick })),
  ].sort(compareChronological);

  const cancelledEntries: HealthLogPrintoutEntry[] = input.includeCancelled
    ? [
        ...cancelledIncidents.map((incident) => ({ kind: 'incident' as const, ...incident })),
        ...cancelledTicks.map((tick) => ({ kind: 'tick' as const, ...tick })),
      ].sort(compareChronological)
    : [];

  return {
    includeCancelled: input.includeCancelled,
    summary: {
      activeIncidents: activeIncidents.length,
      activeTicks: activeTicks.length,
      cancelledIncidents: cancelledIncidents.length,
      cancelledTicks: cancelledTicks.length,
    },
    activeEntries,
    cancelledEntries,
  };
}

/**
 * Shape the single-child departure Tick slip for parents: strictly active (non-cancelled) Ticks for that
 * Participant ordered by sequence number (`#1, #2, ...`), partitioned into front and back body diagram pins.
 * @param input Participant identity and their Turnus Ticks
 */
export function buildTickDepartureSlip(input: {
  readonly participant: TickDepartureSlipModel['participant'];
  readonly ticks: readonly TickDepartureSlipTickInput[];
}): TickDepartureSlipModel {
  const activeTicks: TickDepartureSlipTick[] = input.ticks
    .filter(({ cancelledAt }) => cancelledAt === null)
    .map(({ id, sequenceNumber, side, xPct, yPct, removalStatus, foundAt }) => ({
      id,
      sequenceNumber,
      side,
      xPct,
      yPct,
      removalStatus,
      foundAt,
    }))
    .sort((one, other) => one.sequenceNumber - other.sequenceNumber || one.id.localeCompare(other.id));

  return {
    participant: input.participant,
    activeTicks,
    frontTicks: activeTicks.filter(({ side }) => side === 'front'),
    backTicks: activeTicks.filter(({ side }) => side === 'back'),
  };
}
