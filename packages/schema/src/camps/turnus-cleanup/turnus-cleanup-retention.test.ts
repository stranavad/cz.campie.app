import { describe, expect, it } from 'vitest';

import {
  defaultSelectedCleanupCategories,
  hasRemainingDefaultStatutoryData,
  isBeforeStatutoryDeadline,
  isCleanupReminderDue,
  isTurnusFinished,
  statutoryRetainUntil,
} from './turnus-cleanup-retention.ts';
import type { CleanupCategoryCounts } from './turnus-cleanup.resource.ts';

const FULL_COUNTS: CleanupCategoryCounts = {
  camp_letters: 3,
  vedouci_vypis_scans: 2,
  health_records: 4,
  registration_health_note: 1,
  guardian_uploads: 5,
  internal_documents: 2,
  prihlasky: 4,
  birth_numbers: 4,
  camp_health_log: 6,
  signed_consents: 4,
};

const EMPTY_COUNTS: CleanupCategoryCounts = {
  camp_letters: 0,
  vedouci_vypis_scans: 0,
  health_records: 0,
  registration_health_note: 0,
  guardian_uploads: 0,
  internal_documents: 0,
  prihlasky: 0,
  birth_numbers: 0,
  camp_health_log: 0,
  signed_consents: 0,
};

describe('turnus cleanup retention rules', () => {
  it('computes the 6-month statutory retention date including month-end clamping', () => {
    expect(statutoryRetainUntil('2027-07-15')).toBe('2028-01-15');
    expect(statutoryRetainUntil('2027-08-31')).toBe('2028-02-29');
    expect(statutoryRetainUntil('2026-08-31')).toBe('2027-02-28');
  });

  it('uses Europe/Prague midnight for Turnus end and 6-month deadline boundaries', () => {
    // 2027-07-15 21:59 UTC is 23:59 CEST (still 2027-07-15 in Prague); 22:00 UTC is 00:00 CEST on 2027-07-16.
    expect(isTurnusFinished('2027-07-15', new Date('2027-07-15T21:59:59Z'))).toBe(false);
    expect(isTurnusFinished('2027-07-15', new Date('2027-07-15T22:00:00Z'))).toBe(true);

    // 2028-01-14 22:59 UTC is 23:59 CET (still 2028-01-14 in Prague); 23:00 UTC is 00:00 CET on 2028-01-15.
    expect(isBeforeStatutoryDeadline('2027-07-15', new Date('2028-01-14T22:59:59Z'))).toBe(true);
    expect(isCleanupReminderDue('2027-07-15', new Date('2028-01-14T22:59:59Z'))).toBe(false);
    expect(isBeforeStatutoryDeadline('2027-07-15', new Date('2028-01-14T23:00:00Z'))).toBe(false);
    expect(isCleanupReminderDue('2027-07-15', new Date('2028-01-14T23:00:00Z'))).toBe(true);
  });

  it('preselects immediate categories right after Turnus, and all except signed_consents at 6 months', () => {
    expect(defaultSelectedCleanupCategories('2027-07-15', new Date('2027-07-15T12:00:00Z'), FULL_COUNTS)).toEqual([]);
    expect(defaultSelectedCleanupCategories('2027-07-15', new Date('2027-07-16T12:00:00Z'), FULL_COUNTS)).toEqual([
      'camp_letters',
      'vedouci_vypis_scans',
    ]);
    expect(defaultSelectedCleanupCategories('2027-07-15', new Date('2028-01-15T12:00:00Z'), FULL_COUNTS)).toEqual([
      'camp_letters',
      'vedouci_vypis_scans',
      'health_records',
      'registration_health_note',
      'guardian_uploads',
      'internal_documents',
      'prihlasky',
      'birth_numbers',
      'camp_health_log',
    ]);
    // Categories with zero items are omitted from default selection.
    expect(
      defaultSelectedCleanupCategories('2027-07-15', new Date('2028-01-15T12:00:00Z'), {
        ...EMPTY_COUNTS,
        health_records: 2,
        signed_consents: 3,
      }),
    ).toEqual(['health_records']);
  });

  it('checks default statutory categories only when deciding whether reminder data remains', () => {
    expect(hasRemainingDefaultStatutoryData(EMPTY_COUNTS)).toBe(false);
    expect(hasRemainingDefaultStatutoryData({ ...EMPTY_COUNTS, signed_consents: 4 })).toBe(false);
    expect(hasRemainingDefaultStatutoryData({ ...EMPTY_COUNTS, camp_letters: 2, vedouci_vypis_scans: 1 })).toBe(false);
    expect(hasRemainingDefaultStatutoryData({ ...EMPTY_COUNTS, guardian_uploads: 1 })).toBe(true);
    expect(hasRemainingDefaultStatutoryData({ ...EMPTY_COUNTS, camp_health_log: 1 })).toBe(true);
  });
});
