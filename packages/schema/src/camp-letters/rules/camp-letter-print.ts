import type { CampLetterPrintMode } from '../camp-letter/camp-letter.resource.ts';

export interface SortableCampLetter {
  readonly id: string;
  readonly oddilPosition: number | null;
  readonly oddilName: string | null;
  readonly lastName: string;
  readonly firstName: string;
  readonly targetDeliveryDate: string;
  readonly createdAt: string;
}

export interface CampLetterSheet<T> {
  readonly sheetIndex: number;
  readonly top: T;
  readonly bottom: T | null;
  readonly includeBackPage: boolean;
}

export interface CampLetterPrintSummary {
  readonly letterCount: number;
  readonly withPhotoCount: number;
  readonly withoutPhotoCount: number;
  readonly a4Sheets: number;
  readonly withPhotoA4Sheets: number;
  readonly withoutPhotoA4Sheets: number;
}

/**
 * Tell whether a Camp letter print mode produces paired duplex back pages.
 * @param mode requested print mode
 */
export function isCampLetterDuplexMode(mode: CampLetterPrintMode): boolean {
  return mode === 'duplex_photos_only' || mode === 'duplex_all';
}

/**
 * Tell whether a letter is included when printing in the given print mode.
 * @param hasPhoto whether the letter has a back-side photo attached
 * @param mode requested print mode
 */
export function matchesCampLetterPrintMode(hasPhoto: boolean, mode: CampLetterPrintMode): boolean {
  if (mode === 'duplex_photos_only') {
    return hasPhoto;
  }

  if (mode === 'single_no_photos') {
    return !hasPhoto;
  }

  return true;
}

/**
 * Compute A4 paper sheet counts (2x A5 landscape per A4 portrait sheet) for a set of letters.
 * @param letters letters to summarize
 */
export function summarizeCampLetterPrintBatch(
  letters: readonly { readonly hasPhoto: boolean }[],
): CampLetterPrintSummary {
  let withPhotoCount = 0;

  for (const letter of letters) {
    if (letter.hasPhoto) {
      withPhotoCount += 1;
    }
  }

  const letterCount = letters.length;
  const withoutPhotoCount = letterCount - withPhotoCount;

  return {
    letterCount,
    withPhotoCount,
    withoutPhotoCount,
    a4Sheets: Math.ceil(letterCount / 2),
    withPhotoA4Sheets: Math.ceil(withPhotoCount / 2),
    withoutPhotoA4Sheets: Math.ceil(withoutPhotoCount / 2),
  };
}

function compareCzechText(left: string, right: string): number {
  return left.localeCompare(right, 'cs', { sensitivity: 'base' });
}

/**
 * Sort Camp letters deterministically for physical camp distribution: by Oddíl (when active, unassigned last),
 * then Participant surname and first name in Czech collation, then target delivery date and creation time.
 * @param letters letters to sort
 * @param options whether Oddíly ordering is active
 */
export function sortCampLettersForPrint<T extends SortableCampLetter>(
  letters: readonly T[],
  options: { readonly sortByOddil: boolean },
): T[] {
  return [...letters].sort((left, right) => {
    if (options.sortByOddil) {
      const leftPos = left.oddilPosition ?? Number.MAX_SAFE_INTEGER;
      const rightPos = right.oddilPosition ?? Number.MAX_SAFE_INTEGER;

      if (leftPos !== rightPos) {
        return leftPos - rightPos;
      }

      const oddilCmp = compareCzechText(left.oddilName ?? '', right.oddilName ?? '');

      if (oddilCmp !== 0) {
        return oddilCmp;
      }
    }

    const lastNameCmp = compareCzechText(left.lastName, right.lastName);

    if (lastNameCmp !== 0) {
      return lastNameCmp;
    }

    const firstNameCmp = compareCzechText(left.firstName, right.firstName);

    if (firstNameCmp !== 0) {
      return firstNameCmp;
    }

    if (left.targetDeliveryDate !== right.targetDeliveryDate) {
      return left.targetDeliveryDate < right.targetDeliveryDate ? -1 : 1;
    }

    if (left.createdAt !== right.createdAt) {
      return left.createdAt < right.createdAt ? -1 : 1;
    }

    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
}

/**
 * Pair ordered Camp letters into A4 portrait sheets holding 2x A5 landscape halves (top, bottom).
 * In duplex modes every front page is paired with an explicit back page so odd counts and no-photo letters
 * render cleanly blank back halves and photos can never shift onto the wrong child's letter.
 * @param orderedLetters already-sorted letters
 * @param mode requested print mode
 */
export function buildCampLetterPrintSheets<T>(
  orderedLetters: readonly T[],
  mode: CampLetterPrintMode,
): CampLetterSheet<T>[] {
  const includeBackPage = isCampLetterDuplexMode(mode);
  const sheets: CampLetterSheet<T>[] = [];

  for (let index = 0; index < orderedLetters.length; index += 2) {
    const top = orderedLetters[index];

    if (top === undefined) {
      continue;
    }

    const bottom = orderedLetters[index + 1] ?? null;

    sheets.push({
      sheetIndex: sheets.length,
      top,
      bottom,
      includeBackPage,
    });
  }

  return sheets;
}
