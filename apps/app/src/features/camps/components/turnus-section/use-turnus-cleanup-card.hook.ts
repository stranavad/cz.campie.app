import { useState } from 'react';

import {
  CLEANUP_CATEGORIES,
  defaultCleanupSelection,
  STATUTORY_CLEANUP_CATEGORIES,
  type CleanupCategory,
} from '@repo/schema/camps';

import { useRunTurnusCleanupMutation, useTurnusCleanupQuery } from '@/features/camps/api/camps.queries';
import { HttpError } from '@/lib/api';

const STATUTORY_SET = new Set<CleanupCategory>(STATUTORY_CLEANUP_CATEGORIES);

/**
 * State and actions for the Owner-only Post-Turnus cleanup wrap-up card.
 * @param organisationId current Organisation id
 * @param turnusId finished Turnus id
 */
export function useTurnusCleanupCard(organisationId: string, turnusId: string) {
  const query = useTurnusCleanupQuery(organisationId, turnusId);
  const mutation = useRunTurnusCleanupMutation(organisationId, turnusId);
  // Null uses the server-informed defaults (immediate right after Turnus; all except signed_consents at 6 months).
  const [selectionOverride, setSelectionOverride] = useState<CleanupCategory[] | null>(null);
  const [isConfirmOpen, setConfirmOpen] = useState(false);

  const preview = query.data;
  const defaultSelected = preview === undefined ? [] : defaultCleanupSelection(preview);
  const selected = (selectionOverride ?? defaultSelected).filter((category) => (preview?.counts[category] ?? 0) > 0);
  const selectedSet = new Set(selected);
  const hasAnyRemaining = preview !== undefined && CLEANUP_CATEGORIES.some((category) => preview.counts[category] > 0);
  const hasEarlyStatutorySelected =
    preview?.beforeStatutoryDeadline === true && selected.some((category) => STATUTORY_SET.has(category));
  const failureCode = mutation.error instanceof HttpError ? mutation.error.code : undefined;

  const toggle = (category: CleanupCategory) => {
    if (preview === undefined || preview.counts[category] === 0) {
      return;
    }

    const next = selectedSet.has(category) ? selected.filter((item) => item !== category) : [...selected, category];

    setSelectionOverride(next);
  };

  const run = () => {
    if (selected.length === 0) {
      return;
    }

    mutation.mutate(
      { categories: selected },
      {
        onSuccess: () => {
          setSelectionOverride(null);
          setConfirmOpen(false);
        },
        onError: () => {
          setConfirmOpen(false);
        },
      },
    );
  };

  return {
    preview,
    isLoading: query.isPending,
    isError: query.isError,
    selected,
    selectedSet,
    hasAnyRemaining,
    hasEarlyStatutorySelected,
    isConfirmOpen,
    openConfirm: () => setConfirmOpen(true),
    closeConfirm: () => setConfirmOpen(false),
    toggle,
    run,
    isRunning: mutation.isPending,
    hasSucceeded: mutation.isSuccess,
    hasFailed: mutation.isError,
    isNotFinishedError: failureCode === 'turnus_not_finished',
  };
}
