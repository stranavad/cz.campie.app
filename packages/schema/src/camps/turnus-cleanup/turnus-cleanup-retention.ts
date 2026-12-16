import { addMonths, pragueDateOf } from '@repo/schema/shared';

import {
  DEFAULT_STATUTORY_CLEANUP_CATEGORIES,
  IMMEDIATE_CLEANUP_CATEGORIES,
  type CleanupCategory,
  type CleanupCategoryCounts,
} from './turnus-cleanup.resource.ts';

// Czech statutory 6-month retention period under § 11 odst. 1 písm. e) zákona č. 258/2000 Sb.
export const STATUTORY_RETENTION_MONTHS = 6;

/**
 * Compute the date (YYYY-MM-DD in Europe/Prague) until which statutory Turnus records must be retained:
 * six calendar months after the Turnus end date.
 * @param endDate Turnus end date (YYYY-MM-DD)
 */
export function statutoryRetainUntil(endDate: string): string {
  return addMonths(endDate, STATUTORY_RETENTION_MONTHS);
}

/**
 * Tell whether a Turnus has finished on the Prague calendar (`today > endDate`).
 * @param endDate Turnus end date (YYYY-MM-DD)
 * @param now current instant
 */
export function isTurnusFinished(endDate: string, now: Date): boolean {
  return pragueDateOf(now) > endDate;
}

/**
 * Tell whether the 6-month statutory retention period is still running on the Prague calendar.
 * @param endDate Turnus end date (YYYY-MM-DD)
 * @param now current instant
 */
export function isBeforeStatutoryDeadline(endDate: string, now: Date): boolean {
  return pragueDateOf(now) < statutoryRetainUntil(endDate);
}

/**
 * Tell whether the 6-month cleanup reminder is due for a Turnus (`today >= endDate + 6 months` in Prague).
 * @param endDate Turnus end date (YYYY-MM-DD)
 * @param now current instant
 */
export function isCleanupReminderDue(endDate: string, now: Date): boolean {
  return pragueDateOf(now) >= statutoryRetainUntil(endDate);
}

/**
 * Tell whether any of the default 6-month cleanup categories still hold data (excluding signed Consents
 * and immediate-only categories).
 * @param counts current per-category item counts
 */
export function hasRemainingDefaultStatutoryData(counts: CleanupCategoryCounts): boolean {
  return DEFAULT_STATUTORY_CLEANUP_CATEGORIES.some((category) => counts[category] > 0);
}

/**
 * Pick the categories preselected by default from a cleanup preview: nothing before the Turnus ends,
 * immediate categories once it ends, plus all statutory categories except signed Consents once 6 months
 * have elapsed, filtered to categories that currently hold data.
 * @param preview finished flag, statutory deadline flag, and current per-category item counts
 */
export function defaultCleanupSelection(preview: {
  readonly finished: boolean;
  readonly beforeStatutoryDeadline: boolean;
  readonly counts: CleanupCategoryCounts;
}): CleanupCategory[] {
  if (!preview.finished) {
    return [];
  }

  const candidates: readonly CleanupCategory[] = preview.beforeStatutoryDeadline
    ? IMMEDIATE_CLEANUP_CATEGORIES
    : [...IMMEDIATE_CLEANUP_CATEGORIES, ...DEFAULT_STATUTORY_CLEANUP_CATEGORIES];

  return candidates.filter((category) => preview.counts[category] > 0);
}

/**
 * Pick the categories preselected by default in the Owner cleanup UI for a given Turnus end date and clock.
 * @param endDate Turnus end date (YYYY-MM-DD)
 * @param now current instant
 * @param counts current per-category item counts
 */
export function defaultSelectedCleanupCategories(
  endDate: string,
  now: Date,
  counts: CleanupCategoryCounts,
): CleanupCategory[] {
  return defaultCleanupSelection({
    finished: isTurnusFinished(endDate, now),
    beforeStatutoryDeadline: isBeforeStatutoryDeadline(endDate, now),
    counts,
  });
}
