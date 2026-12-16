import { describe, expect, it } from 'vitest';

import {
  canCarryoverVypis,
  isVypisValidForTurnus,
  subtractCalendarMonths,
  vypisComplianceState,
  vypisEarliestValidIssueDate,
} from './vypis-validity.ts';

describe('2027 výpis validity', () => {
  it('subtracts 3 calendar months cleanly across year boundaries and shorter months', () => {
    expect(subtractCalendarMonths('2027-07-04', 3)).toBe('2027-04-04');
    expect(subtractCalendarMonths('2027-02-15', 3)).toBe('2026-11-15');
    expect(subtractCalendarMonths('2027-05-31', 3)).toBe('2027-02-28');
    expect(subtractCalendarMonths('2028-05-31', 3)).toBe('2028-02-29');
    expect(vypisEarliestValidIssueDate('2027-07-04')).toBe('2027-04-04');
  });

  it('is valid on the exact 3-month boundary and on Turnus.startDate, expired 1 day earlier', () => {
    const startDate = '2027-07-04';

    expect(isVypisValidForTurnus('2027-04-04', startDate)).toBe(true);
    expect(isVypisValidForTurnus('2027-07-04', startDate)).toBe(true);
    expect(isVypisValidForTurnus('2027-04-03', startDate)).toBe(false);
    expect(isVypisValidForTurnus('2027-07-05', startDate)).toBe(false);

    expect(vypisComplianceState({ status: 'verified', issueDate: '2027-04-04' }, startDate)).toBe('ok');
    expect(vypisComplianceState({ status: 'verified', issueDate: '2027-07-04' }, startDate)).toBe('ok');
    expect(vypisComplianceState({ status: 'verified', issueDate: '2027-04-03' }, startDate)).toBe('expired_for_turnus');
    expect(vypisComplianceState({ status: 'verified', issueDate: '2027-07-05' }, startDate)).toBe('expired_for_turnus');
  });

  it('stays anchored to Turnus.startDate with no dependency on current time', () => {
    const startDate = '2027-07-04';
    const check = { status: 'verified' as const, issueDate: '2027-05-10' };

    // Result is purely a function of issueDate and Turnus.startDate, identical during later KHS inspections.
    expect(vypisComplianceState(check, startDate)).toBe('ok');
  });

  it('handles exemptions and missing records', () => {
    expect(vypisComplianceState({ status: 'exempt_pedagogical', issueDate: null }, '2027-07-04')).toBe('exempt');
    expect(vypisComplianceState({ status: 'exempt_health', issueDate: null }, '2027-07-04')).toBe('exempt');
    expect(vypisComplianceState({ status: 'missing', issueDate: null }, '2027-07-04')).toBe('missing');
    expect(vypisComplianceState({ status: 'verified', issueDate: null }, '2027-07-04')).toBe('missing');
  });

  it('evaluates carryover eligibility against the target Turnus.startDate', () => {
    expect(canCarryoverVypis({ status: 'exempt_pedagogical', issueDate: null }, '2027-08-01')).toBe(true);
    expect(canCarryoverVypis({ status: 'exempt_health', issueDate: null }, '2027-08-01')).toBe(true);
    expect(canCarryoverVypis({ status: 'missing', issueDate: null }, '2027-08-01')).toBe(false);

    // Valid for Turnus 1 (2027-07-04) and still valid for Turnus 2 (2027-08-01, earliest 2027-05-01).
    expect(canCarryoverVypis({ status: 'verified', issueDate: '2027-05-01' }, '2027-08-01')).toBe(true);
    // Valid for Turnus 1 (2027-07-04), but 1 day too old for Turnus 2 (2027-08-01).
    expect(canCarryoverVypis({ status: 'verified', issueDate: '2027-04-30' }, '2027-08-01')).toBe(false);
  });
});
