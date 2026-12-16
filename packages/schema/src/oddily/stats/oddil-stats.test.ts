import { describe, expect, it } from 'vitest';

import { ageOnStart } from '@repo/schema/camps';

import { calculateOddilStats, friendLinkStatus, summarizeFriendLinks } from './oddil-stats.ts';

describe('ageOnStart (Oddíly edge cases)', () => {
  it('computes completed years for birthdays before, on and after the Turnus start date', () => {
    expect(ageOnStart('2018-07-03', '2027-07-04')).toBe(9);
    expect(ageOnStart('2018-07-04', '2027-07-04')).toBe(9);
    expect(ageOnStart('2018-07-05', '2027-07-04')).toBe(8);
    expect(ageOnStart('2027-07-04', '2027-07-04')).toBe(0);
  });

  it('handles leap-day birthdays across both non-leap and leap Turnus years', () => {
    expect(ageOnStart('2020-02-29', '2027-02-28')).toBe(6);
    expect(ageOnStart('2020-02-29', '2027-03-01')).toBe(7);
    expect(ageOnStart('2020-02-29', '2028-02-28')).toBe(7);
    expect(ageOnStart('2020-02-29', '2028-02-29')).toBe(8);
  });
});

describe('calculateOddilStats', () => {
  it('returns zeroes and null age bounds for an empty group', () => {
    expect(calculateOddilStats([])).toEqual({
      total: 0,
      boys: 0,
      girls: 0,
      unknownGender: 0,
      minAge: null,
      maxAge: null,
      averageAge: null,
    });
  });

  it('counts boys, girls and unknown genders and rounds averageAge to 1 decimal', () => {
    expect(
      calculateOddilStats([
        { gender: 'boy', ageOnStart: 10 },
        { gender: 'girl', ageOnStart: 11 },
        { gender: null, ageOnStart: 11 },
      ]),
    ).toEqual({
      total: 3,
      boys: 1,
      girls: 1,
      unknownGender: 1,
      minAge: 10,
      maxAge: 11,
      averageAge: 10.7,
    });
  });

  it('ignores null ages in age stats while counting every Participant in total and gender', () => {
    expect(
      calculateOddilStats([
        { gender: 'boy', ageOnStart: 9 },
        { gender: 'girl', ageOnStart: 12 },
        { gender: null, ageOnStart: null },
      ]),
    ).toEqual({
      total: 3,
      boys: 1,
      girls: 1,
      unknownGender: 1,
      minAge: 9,
      maxAge: 12,
      averageAge: 10.5,
    });

    expect(calculateOddilStats([{ gender: null, ageOnStart: null }])).toEqual({
      total: 1,
      boys: 0,
      girls: 0,
      unknownGender: 1,
      minAge: null,
      maxAge: null,
      averageAge: null,
    });
  });
});

describe('friendLinkStatus', () => {
  it('marks two friends in the same Oddíl as together and different or Unassigned friends as apart', () => {
    expect(friendLinkStatus('oddil-1', 'oddil-1')).toBe('together');
    expect(friendLinkStatus('oddil-1', 'oddil-2')).toBe('apart');
    expect(friendLinkStatus('oddil-1', null)).toBe('apart');
    expect(friendLinkStatus(null, 'oddil-1')).toBe('apart');
    expect(friendLinkStatus(null, null)).toBe('apart');
  });
});

describe('summarizeFriendLinks', () => {
  it('deduplicates symmetric pairs, counts two Unassigned friends as apart, and ignores self or unknown links', () => {
    expect(
      summarizeFriendLinks([
        { id: 'p1', oddilId: 'oddil-1', friendIds: ['p2', 'p1', 'missing'] },
        { id: 'p2', oddilId: 'oddil-1', friendIds: ['p1', 'p3'] },
        { id: 'p3', oddilId: 'oddil-2', friendIds: ['p2'] },
        { id: 'p4', oddilId: null, friendIds: ['p5'] },
        { id: 'p5', oddilId: null, friendIds: ['p4'] },
      ]),
    ).toEqual({
      total: 3,
      together: 1,
      apart: 2,
    });
  });
});
