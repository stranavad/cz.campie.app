import { addDays } from '@repo/schema/shared';

// How and when guardians may hand in a requirement online:
// - `anytime`: online upload open immediately after Registration
// - `days_before_start`: online upload opens `openDaysBeforeStart` days before `Turnus.startDate` (Prague calendar)
// - `paper_at_checkin`: handed in on paper at departure; online upload is always refused
export const DOCUMENT_SUBMISSION_MODES = ['anytime', 'days_before_start', 'paper_at_checkin'] as const;

export type DocumentSubmissionMode = (typeof DOCUMENT_SUBMISSION_MODES)[number];

// Built-in pre-filled PDF templates that a Document requirement may link to.
export const GENERATED_DOCUMENT_TEMPLATES = ['posudek', 'bezinfekcnost'] as const;

export type GeneratedDocumentTemplate = (typeof GENERATED_DOCUMENT_TEMPLATES)[number];

export interface DocumentSubmissionTiming {
  readonly submissionMode: DocumentSubmissionMode;
  readonly openDaysBeforeStart: number | null;
}

/**
 * Compute the Prague calendar date (YYYY-MM-DD) when online uploads open for a `days_before_start` requirement;
 * null for other submission modes.
 * @param turnusStartDate Turnus start date (YYYY-MM-DD)
 * @param submissionMode the requirement's submission mode
 * @param openDaysBeforeStart days before Turnus start when uploads open
 */
export function documentOpensOn(
  turnusStartDate: string,
  submissionMode: DocumentSubmissionMode,
  openDaysBeforeStart: number | null,
): string | null {
  if (submissionMode !== 'days_before_start' || openDaysBeforeStart === null) {
    return null;
  }

  return addDays(turnusStartDate, -openDaysBeforeStart);
}

/**
 * Tell whether guardians may upload a file online for a requirement on the given Prague calendar date.
 * @param timing the requirement's submission timing
 * @param turnusStartDate Turnus start date (YYYY-MM-DD)
 * @param todayPrague current Prague calendar date (YYYY-MM-DD)
 */
export function isDocumentUploadOpen(
  timing: DocumentSubmissionTiming,
  turnusStartDate: string,
  todayPrague: string,
): boolean {
  if (timing.submissionMode === 'paper_at_checkin') {
    return false;
  }

  if (timing.submissionMode === 'days_before_start') {
    const opensOn = documentOpensOn(turnusStartDate, timing.submissionMode, timing.openDaysBeforeStart);

    return opensOn !== null && todayPrague >= opensOn;
  }

  return true;
}

/**
 * Tell whether a requirement should be excluded from `isOpenForGuardians()` (and pre-camp open-items reminders)
 * on the given Prague calendar date: `paper_at_checkin` before `Turnus.startDate`, and `days_before_start` before
 * `Turnus.startDate - openDaysBeforeStart`.
 * @param timing the requirement's submission timing
 * @param turnusStartDate Turnus start date (YYYY-MM-DD)
 * @param todayPrague current Prague calendar date (YYYY-MM-DD)
 */
export function isRequirementDeferredForGuardians(
  timing: DocumentSubmissionTiming,
  turnusStartDate: string,
  todayPrague: string,
): boolean {
  if (timing.submissionMode === 'paper_at_checkin') {
    return todayPrague < turnusStartDate;
  }

  if (timing.submissionMode === 'days_before_start') {
    const opensOn = documentOpensOn(turnusStartDate, timing.submissionMode, timing.openDaysBeforeStart);

    return opensOn !== null && todayPrague < opensOn;
  }

  return false;
}
