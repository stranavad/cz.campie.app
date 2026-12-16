import { describe, expect, it } from 'vitest';

import { documentOpensOn, isDocumentUploadOpen, isRequirementDeferredForGuardians } from './document-timing.ts';

describe('documentOpensOn', () => {
  it('returns the Turnus start date minus openDaysBeforeStart for days_before_start', () => {
    expect(documentOpensOn('2027-07-10', 'days_before_start', 2)).toBe('2027-07-08');
    expect(documentOpensOn('2027-07-01', 'days_before_start', 2)).toBe('2027-06-29');
    expect(documentOpensOn('2027-07-10', 'days_before_start', 0)).toBe('2027-07-10');
  });

  it('returns null for anytime and paper_at_checkin', () => {
    expect(documentOpensOn('2027-07-10', 'anytime', null)).toBeNull();
    expect(documentOpensOn('2027-07-10', 'paper_at_checkin', null)).toBeNull();
  });
});

describe('isDocumentUploadOpen', () => {
  it('is always open for anytime and never open for paper_at_checkin', () => {
    expect(
      isDocumentUploadOpen({ submissionMode: 'anytime', openDaysBeforeStart: null }, '2027-07-10', '2027-01-01'),
    ).toBe(true);
    expect(
      isDocumentUploadOpen(
        { submissionMode: 'paper_at_checkin', openDaysBeforeStart: null },
        '2027-07-10',
        '2027-07-10',
      ),
    ).toBe(false);
    expect(
      isDocumentUploadOpen(
        { submissionMode: 'paper_at_checkin', openDaysBeforeStart: null },
        '2027-07-10',
        '2027-07-11',
      ),
    ).toBe(false);
  });

  it('opens on Turnus.startDate - openDaysBeforeStart for days_before_start', () => {
    const timing = { submissionMode: 'days_before_start', openDaysBeforeStart: 2 } as const;

    expect(isDocumentUploadOpen(timing, '2027-07-10', '2027-07-07')).toBe(false);
    expect(isDocumentUploadOpen(timing, '2027-07-10', '2027-07-08')).toBe(true);
    expect(isDocumentUploadOpen(timing, '2027-07-10', '2027-07-10')).toBe(true);
  });
});

describe('isRequirementDeferredForGuardians', () => {
  it('is never deferred for anytime', () => {
    expect(
      isRequirementDeferredForGuardians(
        { submissionMode: 'anytime', openDaysBeforeStart: null },
        '2027-07-10',
        '2027-01-01',
      ),
    ).toBe(false);
  });

  it('defers paper_at_checkin strictly before Turnus.startDate', () => {
    const timing = { submissionMode: 'paper_at_checkin', openDaysBeforeStart: null } as const;

    expect(isRequirementDeferredForGuardians(timing, '2027-07-10', '2027-07-09')).toBe(true);
    expect(isRequirementDeferredForGuardians(timing, '2027-07-10', '2027-07-10')).toBe(false);
    expect(isRequirementDeferredForGuardians(timing, '2027-07-10', '2027-07-11')).toBe(false);
  });

  it('defers days_before_start strictly before Turnus.startDate - openDaysBeforeStart', () => {
    const timing = { submissionMode: 'days_before_start', openDaysBeforeStart: 2 } as const;

    expect(isRequirementDeferredForGuardians(timing, '2027-07-10', '2027-07-07')).toBe(true);
    expect(isRequirementDeferredForGuardians(timing, '2027-07-10', '2027-07-08')).toBe(false);
    expect(isRequirementDeferredForGuardians(timing, '2027-07-10', '2027-07-10')).toBe(false);
  });
});
