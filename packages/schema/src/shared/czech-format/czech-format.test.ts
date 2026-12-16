import { describe, expect, it } from 'vitest';

import { czechDate, czechDateTime, czechStorageSize, czk } from './czech-format.ts';

describe('Czech formats', () => {
  it('writes a date without leading zeros', () => {
    expect(czechDate('2027-07-04')).toBe('4. 7. 2027');
  });

  it('writes an instant at its Prague time, summer time included', () => {
    expect(czechDateTime(new Date('2027-07-04T08:05:00Z'))).toBe('4. 7. 2027 10:05');
  });

  it('writes money with a non-breaking thousands space', () => {
    expect(czk(13_300)).toBe('13 300 Kč');
  });

  it('writes storage size in MB and GB with Czech decimal formatting', () => {
    expect(czechStorageSize(0)).toBe('0 MB');
    expect(czechStorageSize(512)).toBe('< 0,1 MB');
    expect(czechStorageSize(524_288)).toBe('0,5 MB');
    expect(czechStorageSize(12_582_912)).toBe('12 MB');
    expect(czechStorageSize(13_107_200)).toBe('12,5 MB');
    expect(czechStorageSize(1_073_741_824)).toBe('1 GB');
    expect(czechStorageSize(1_342_177_280)).toBe('1,25 GB');
  });
});
