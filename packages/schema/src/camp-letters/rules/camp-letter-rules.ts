import { addDays, daysBetween, pragueDateOf, pragueLocalOf } from '@repo/schema/shared';

import {
  CAMP_LETTER_SAME_DAY_CUTOFF_HOUR,
  CAMP_LETTER_WINDOW_DAYS_BEFORE_START,
  type CampLetterWindowState,
} from '../camp-letter/camp-letter.resource.ts';

export interface CampLetterTurnusDates {
  readonly startDate: string;
  readonly endDate: string;
}

export interface CampLetterWindow {
  readonly opensOn: string;
  readonly closesOn: string;
}

/**
 * Compute the Europe/Prague calendar dates during which Camp letters may be written for a Turnus:
 * 14 days before Turnus startDate through Turnus endDate inclusive.
 * @param turnus Turnus start and end calendar dates (YYYY-MM-DD)
 */
export function campLetterWindowOf(turnus: CampLetterTurnusDates): CampLetterWindow {
  return {
    opensOn: addDays(turnus.startDate, -CAMP_LETTER_WINDOW_DAYS_BEFORE_START),
    closesOn: turnus.endDate,
  };
}

/**
 * Tell whether Camp letter writing is before, open, or closed for a Turnus at `now` (Europe/Prague).
 * @param turnus Turnus start and end calendar dates (YYYY-MM-DD)
 * @param now current instant
 */
export function campLetterWindowStateOf(turnus: CampLetterTurnusDates, now: Date): CampLetterWindowState {
  const today = pragueDateOf(now);
  const { opensOn, closesOn } = campLetterWindowOf(turnus);

  if (today < opensOn) {
    return 'before';
  }

  if (today > closesOn) {
    return 'closed';
  }

  return 'open';
}

/**
 * Tell whether a chosen target delivery date is allowed for a Turnus at `now` (Europe/Prague):
 * inside Turnus.startDate..Turnus.endDate inclusive and not in the past relative to today in Prague.
 * @param targetDeliveryDate YYYY-MM-DD calendar date
 * @param turnus Turnus start and end calendar dates (YYYY-MM-DD)
 * @param now current instant
 */
export function isTargetDeliveryDateAllowed(
  targetDeliveryDate: string,
  turnus: CampLetterTurnusDates,
  now: Date,
): boolean {
  const today = pragueDateOf(now);

  return targetDeliveryDate >= turnus.startDate && targetDeliveryDate <= turnus.endDate && targetDeliveryDate >= today;
}

/**
 * List every calendar date (YYYY-MM-DD) of a Turnus from startDate through endDate inclusive.
 * @param turnus Turnus start and end calendar dates (YYYY-MM-DD)
 */
export function turnusDeliveryDatesOf(turnus: CampLetterTurnusDates): string[] {
  const span = daysBetween(turnus.startDate, turnus.endDate);

  if (span < 0) {
    return [];
  }

  const dates: string[] = [];

  for (let offset = 0; offset <= span; offset++) {
    dates.push(addDays(turnus.startDate, offset));
  }

  return dates;
}

/**
 * Tell whether choosing `targetDeliveryDate` at `now` falls on today after 12:00 Europe/Prague,
 * when camp staff may already have printed the day's mail batch.
 * @param targetDeliveryDate YYYY-MM-DD calendar date
 * @param now current instant
 */
export function isAfterSameDayPrintCutoff(targetDeliveryDate: string, now: Date): boolean {
  const today = pragueDateOf(now);

  if (targetDeliveryDate !== today) {
    return false;
  }

  const hour = Number(pragueLocalOf(now).slice(11, 13));

  return hour >= CAMP_LETTER_SAME_DAY_CUTOFF_HOUR;
}
