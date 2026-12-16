import { describe, expect, it } from 'vitest';

import type { ParticipantStatus } from '@repo/schema/registrations';

import {
  campTimeProgressOf,
  partitionPortalRegistrations,
  portalTurnusPhaseOf,
  type PortalRegistrationPartitionInput,
} from './portal-turnus-phase.ts';

const registration = (
  id: string,
  startDate: string,
  endDate: string,
  options: { statuses?: readonly ParticipantStatus[]; balance?: number } = {},
): PortalRegistrationPartitionInput & { id: string } => ({
  id,
  turnus: { startDate, endDate },
  participants: (options.statuses ?? ['registered']).map((status) => ({ status })),
  balance: options.balance ?? 0,
});

describe('portalTurnusPhaseOf', () => {
  const turnus = { startDate: '2027-07-04', endDate: '2027-07-17' };

  it('returns upcoming before startDate and past after endDate', () => {
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-03T12:00:00Z'))).toEqual({ kind: 'upcoming' });
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-18T12:00:00Z'))).toEqual({ kind: 'past' });
  });

  it('counts 1-based camp days inclusively from startDate through endDate', () => {
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-04T08:00:00Z'))).toEqual({
      kind: 'in_progress',
      day: 1,
      totalDays: 14,
    });
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-10T08:00:00Z'))).toEqual({
      kind: 'in_progress',
      day: 7,
      totalDays: 14,
    });
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-17T08:00:00Z'))).toEqual({
      kind: 'in_progress',
      day: 14,
      totalDays: 14,
    });
  });

  it('handles a single-day Turnus as day 1 of 1', () => {
    expect(
      portalTurnusPhaseOf({ startDate: '2027-08-01', endDate: '2027-08-01' }, new Date('2027-08-01T10:00:00Z')),
    ).toEqual({
      kind: 'in_progress',
      day: 1,
      totalDays: 1,
    });
  });

  it('uses Europe/Prague calendar boundaries near midnight UTC in summer (CEST) and winter (CET)', () => {
    // 2027-07-03T21:59:59Z is 23:59:59 in Prague (still July 3 -> upcoming); 22:00:00Z is 00:00:00 July 4 (Day 1).
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-03T21:59:59Z'))).toEqual({ kind: 'upcoming' });
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-03T22:00:00Z'))).toEqual({
      kind: 'in_progress',
      day: 1,
      totalDays: 14,
    });

    // 2027-07-17T21:59:59Z is 23:59:59 July 17 (last day); 22:00:00Z is 00:00:00 July 18 (past).
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-17T21:59:59Z'))).toEqual({
      kind: 'in_progress',
      day: 14,
      totalDays: 14,
    });
    expect(portalTurnusPhaseOf(turnus, new Date('2027-07-17T22:00:00Z'))).toEqual({ kind: 'past' });

    // Winter camp (UTC+1): 2027-02-07T22:59:59Z is 23:59:59 Feb 7; 23:00:00Z is 00:00:00 Feb 8.
    const winter = { startDate: '2027-02-08', endDate: '2027-02-12' };
    expect(portalTurnusPhaseOf(winter, new Date('2027-02-07T22:59:59Z'))).toEqual({ kind: 'upcoming' });
    expect(portalTurnusPhaseOf(winter, new Date('2027-02-07T23:00:00Z'))).toEqual({
      kind: 'in_progress',
      day: 1,
      totalDays: 5,
    });
  });
});

describe('campTimeProgressOf', () => {
  it('returns progress only when the Turnus is running and at least one Participant is not cancelled', () => {
    const now = new Date('2027-07-06T10:00:00Z');

    expect(
      campTimeProgressOf(registration('a', '2027-07-04', '2027-07-17', { statuses: ['registered'] }), now),
    ).toEqual({
      day: 3,
      totalDays: 14,
    });
    expect(
      campTimeProgressOf(registration('b', '2027-07-04', '2027-07-17', { statuses: ['cancelled', 'registered'] }), now),
    ).toEqual({
      day: 3,
      totalDays: 14,
    });
    expect(
      campTimeProgressOf(registration('c', '2027-07-04', '2027-07-17', { statuses: ['cancelled'] }), now),
    ).toBeNull();
    expect(campTimeProgressOf(registration('d', '2027-07-20', '2027-07-30'), now)).toBeNull();
    expect(campTimeProgressOf(registration('e', '2027-06-01', '2027-06-10'), now)).toBeNull();
  });
});

describe('partitionPortalRegistrations', () => {
  it('puts running Turnusy first in active, keeps unsettled past Registrations active and archives settled past ones', () => {
    const now = new Date('2027-07-10T10:00:00Z');
    const pastSettled = registration('past-settled', '2026-07-01', '2026-07-14', { balance: 0 });
    const pastUnpaid = registration('past-unpaid', '2027-06-01', '2027-06-10', { balance: 2500 });
    const pastOverpaid = registration('past-overpaid', '2027-06-15', '2027-06-20', { balance: -500 });
    const upcoming1 = registration('upcoming-1', '2027-08-01', '2027-08-14', { balance: 5000 });
    const running1 = registration('running-1', '2027-07-04', '2027-07-17', { balance: 0 });
    const cancelledRunning = registration('cancelled-running', '2027-07-04', '2027-07-17', {
      statuses: ['cancelled'],
      balance: 0,
    });
    const pastCancelledSettled = registration('past-cancelled-settled', '2027-06-15', '2027-06-25', {
      statuses: ['cancelled'],
      balance: 0,
    });

    const result = partitionPortalRegistrations(
      [pastSettled, pastUnpaid, pastOverpaid, upcoming1, running1, cancelledRunning, pastCancelledSettled],
      now,
    );

    expect(result.active.map(({ id }) => id)).toEqual([
      'running-1',
      'past-unpaid',
      'past-overpaid',
      'upcoming-1',
      'cancelled-running',
    ]);
    expect(result.archived.map(({ id }) => id)).toEqual(['past-settled', 'past-cancelled-settled']);
  });
});
