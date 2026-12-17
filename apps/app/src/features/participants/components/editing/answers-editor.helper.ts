import {
  FORM_ANSWER_ERROR_CODES,
  isEmpty,
  type Answers,
  type AnswerValue,
  type FormAnswerErrorCode,
  type FormField,
} from '@repo/schema/form-engine';
import type { AnswerRow } from '@repo/schema/registrations';
import type { FieldError } from '@repo/schema/shared';

import { HttpError } from '@/lib/api';
import { readErrorResponse } from '@/lib/api/error-response.helper';

/**
 * Normalise an answer for diffing: missing, blank text and empty choice lists all count as unanswered.
 * @param value the answer
 */
export function normalizedAnswer(value: AnswerValue | undefined): AnswerValue {
  return isEmpty(value) ? null : (value ?? null);
}

/**
 * Collect only the answers whose normalised value differs from the initial state.
 * @param fields the editable fields
 * @param answers the current answers
 * @param initial the initial answers
 */
export function changedAnswers(fields: readonly FormField[], answers: Answers, initial: Answers): Answers {
  return Object.fromEntries(
    fields
      .filter(
        ({ key }) => JSON.stringify(normalizedAnswer(answers[key])) !== JSON.stringify(normalizedAnswer(initial[key])),
      )
      .map(({ key }) => [key, normalizedAnswer(answers[key])]),
  );
}

/**
 * Keep only answers to custom choice or yes/no fields, the only fields that can affect price lines.
 * @param fields the editable fields
 * @param changed the changed answers
 */
export function priceableAnswers(fields: readonly FormField[], changed: Answers): Answers {
  const keys = new Set(
    fields
      .filter(
        (field) =>
          field.tier === 'custom' &&
          (field.field.type === 'yes_no' ||
            field.field.type === 'single_choice' ||
            field.field.type === 'multiple_choice'),
      )
      .map(({ key }) => key),
  );

  return Object.fromEntries(Object.entries(changed).filter(([key]) => keys.has(key)));
}

/**
 * Map a Registration's or Participant's non-removed answer rows to raw editor values (option ids kept intact).
 * @param rows the answer rows
 */
export function initialAnswersOf(rows: readonly AnswerRow[]): Answers {
  return Object.fromEntries(
    rows.filter(({ state }) => state !== 'removed').map(({ key, rawValue }) => [key, rawValue]),
  );
}

/**
 * Extract the error code and per-field errors from a failed save mutation.
 * @param error the mutation error
 */
export function readSaveError(error: Error | null): { code: string | null; fields: readonly FieldError[] } {
  if (error === null) {
    return { code: null, fields: [] };
  }

  const response = error instanceof HttpError ? readErrorResponse(error.details) : null;

  return { code: response?.code ?? 'unknown', fields: response?.fields ?? [] };
}

/**
 * Narrow an error code to a known form-engine error key for translation.
 * @param code the server error code
 */
export function formErrorCodeOf(code: string): FormAnswerErrorCode | null {
  return FORM_ANSWER_ERROR_CODES.find((known) => known === code) ?? null;
}
