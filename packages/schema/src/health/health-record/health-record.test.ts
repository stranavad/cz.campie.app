import { describe, expect, it } from 'vitest';

import { healthRecordCompleteByDate, isHealthRecordTurnusLocked } from './health-record.resource.ts';

describe('Health record lock and deadline helpers', () => {
  it('locks strictly at Turnus.startDate 00:00 Europe/Prague in summer time (CEST, UTC+2)', () => {
    const startDate = '2027-07-10';

    expect(isHealthRecordTurnusLocked(startDate, new Date('2027-07-09T21:59:59Z'))).toBe(false);
    expect(isHealthRecordTurnusLocked(startDate, new Date('2027-07-09T22:00:00Z'))).toBe(true);
    expect(isHealthRecordTurnusLocked(startDate, new Date('2027-07-10T10:00:00Z'))).toBe(true);
  });

  it('locks strictly at Turnus.startDate 00:00 Europe/Prague in winter time (CET, UTC+1)', () => {
    const startDate = '2027-02-10';

    expect(isHealthRecordTurnusLocked(startDate, new Date('2027-02-09T22:59:59Z'))).toBe(false);
    expect(isHealthRecordTurnusLocked(startDate, new Date('2027-02-09T23:00:00Z'))).toBe(true);
  });

  it('computes the soft complete-by date from Turnus.startDate minus lead days', () => {
    expect(healthRecordCompleteByDate('2027-07-10', 14)).toBe('2027-06-26');
    expect(healthRecordCompleteByDate('2027-07-10', 0)).toBe('2027-07-10');
    expect(healthRecordCompleteByDate('2027-07-10', null)).toBeNull();
  });
});
