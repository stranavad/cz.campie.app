import { describe, expect, it } from 'vitest';

import {
  buildCampLetterPrintSheets,
  isCampLetterDuplexMode,
  matchesCampLetterPrintMode,
  sortCampLettersForPrint,
  summarizeCampLetterPrintBatch,
} from './camp-letter-print.ts';

describe('camp-letter print rules', () => {
  it('identifies duplex print modes and matches photos per mode', () => {
    expect(isCampLetterDuplexMode('duplex_photos_only')).toBe(true);
    expect(isCampLetterDuplexMode('duplex_all')).toBe(true);
    expect(isCampLetterDuplexMode('single_no_photos')).toBe(false);
    expect(isCampLetterDuplexMode('front_only')).toBe(false);

    expect(matchesCampLetterPrintMode(true, 'duplex_photos_only')).toBe(true);
    expect(matchesCampLetterPrintMode(false, 'duplex_photos_only')).toBe(false);
    expect(matchesCampLetterPrintMode(true, 'single_no_photos')).toBe(false);
    expect(matchesCampLetterPrintMode(false, 'single_no_photos')).toBe(true);
    expect(matchesCampLetterPrintMode(true, 'duplex_all')).toBe(true);
    expect(matchesCampLetterPrintMode(false, 'duplex_all')).toBe(true);
    expect(matchesCampLetterPrintMode(true, 'front_only')).toBe(true);
    expect(matchesCampLetterPrintMode(false, 'front_only')).toBe(true);
  });

  it('computes A4 sheet counts for 2x A5 stacking including split photo and no-photo batches', () => {
    expect(summarizeCampLetterPrintBatch([])).toEqual({
      letterCount: 0,
      withPhotoCount: 0,
      withoutPhotoCount: 0,
      a4Sheets: 0,
      withPhotoA4Sheets: 0,
      withoutPhotoA4Sheets: 0,
    });

    const letters = [
      ...Array.from({ length: 14 }, () => ({ hasPhoto: true })),
      ...Array.from({ length: 17 }, () => ({ hasPhoto: false })),
    ];

    expect(summarizeCampLetterPrintBatch(letters)).toEqual({
      letterCount: 31,
      withPhotoCount: 14,
      withoutPhotoCount: 17,
      a4Sheets: 16,
      withPhotoA4Sheets: 7,
      withoutPhotoA4Sheets: 9,
    });
  });

  it('sorts deterministically by Oddíl (unassigned last) then Czech surname and first name', () => {
    const items = [
      {
        id: '1',
        oddilPosition: null,
        oddilName: null,
        lastName: 'Adamová',
        firstName: 'Anna',
        targetDeliveryDate: '2027-07-05',
        createdAt: '2027-07-05T08:00:00.000Z',
      },
      {
        id: '2',
        oddilPosition: 1,
        oddilName: 'Medvědi',
        lastName: 'Černý',
        firstName: 'Jan',
        targetDeliveryDate: '2027-07-05',
        createdAt: '2027-07-05T08:00:00.000Z',
      },
      {
        id: '3',
        oddilPosition: 0,
        oddilName: 'Lišky',
        lastName: 'Novák',
        firstName: 'Petr',
        targetDeliveryDate: '2027-07-05',
        createdAt: '2027-07-05T08:00:00.000Z',
      },
      {
        id: '4',
        oddilPosition: 1,
        oddilName: 'Medvědi',
        lastName: 'Cibulka',
        firstName: 'Tereza',
        targetDeliveryDate: '2027-07-05',
        createdAt: '2027-07-05T08:00:00.000Z',
      },
    ];

    expect(sortCampLettersForPrint(items, { sortByOddil: true }).map(({ id }) => id)).toEqual(['3', '4', '2', '1']);
    expect(sortCampLettersForPrint(items, { sortByOddil: false }).map(({ id }) => id)).toEqual(['1', '4', '2', '3']);
  });

  it('pairs letters into 2x A5 A4 sheets with null bottom half for odd counts and paired duplex back pages', () => {
    const duplexSheets = buildCampLetterPrintSheets(['L1', 'L2', 'L3'], 'duplex_all');

    expect(duplexSheets).toEqual([
      { sheetIndex: 0, top: 'L1', bottom: 'L2', includeBackPage: true },
      { sheetIndex: 1, top: 'L3', bottom: null, includeBackPage: true },
    ]);

    const frontOnlySheets = buildCampLetterPrintSheets(['L1', 'L2', 'L3'], 'front_only');

    expect(frontOnlySheets).toEqual([
      { sheetIndex: 0, top: 'L1', bottom: 'L2', includeBackPage: false },
      { sheetIndex: 1, top: 'L3', bottom: null, includeBackPage: false },
    ]);
  });
});
