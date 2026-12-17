import { useRef, useState } from 'react';

import { REMOVE_TURNUS_ERROR_CODES, type RemoveTurnusErrorCode } from '@repo/schema/camps';

import { useTurnusyQuery } from '@/core/camp-list';
import { useRemoveTurnusMutation } from '@/features/camps/api/camps.queries';
import { HttpError } from '@/lib/api';

// undefined: default (first Turnus when any exists); null: adding a new Turnus; string: selected Turnus id.
type Selection = string | null | undefined;

function removeErrorCodeOf(error: unknown): RemoveTurnusErrorCode | null {
  if (!(error instanceof HttpError) || error.code === undefined) {
    return null;
  }

  return REMOVE_TURNUS_ERROR_CODES.find((code) => code === error.code) ?? null;
}

export function useTurnusSection(organisationId: string, campId: string) {
  const turnusy = useTurnusyQuery(organisationId, campId);
  const remove = useRemoveTurnusMutation(organisationId, campId);
  const [selection, setSelection] = useState<Selection>(undefined);
  const [confirmingRemoval, setConfirmingRemoval] = useState<string | null>(null);
  // The editor sits under the list on narrow screens, so switching or adding brings it into view.
  const editorRef = useRef<HTMLDivElement>(null);
  const list = turnusy.data ?? [];
  const isAdding = selection === null;
  const activeTurnus = isAdding ? null : (list.find((turnus) => turnus.id === selection) ?? list[0] ?? null);
  const activeTurnusId = isAdding ? null : (activeTurnus?.id ?? null);

  const pick = (next: Selection, scroll: boolean) => {
    setConfirmingRemoval(null);
    setSelection(next);

    if (scroll) {
      editorRef.current?.scrollIntoView({ block: 'nearest' });
    }
  };

  return {
    turnusy,
    list,
    editorRef,
    isAdding,
    activeTurnus,
    activeTurnusId,
    select: (turnusId: string) => pick(turnusId, true),
    selectAfterSave: (turnusId: string) => pick(turnusId, false),
    add: () => pick(null, true),
    cancelNew: () => pick(undefined, false),
    // The removal of the Turnus being edited; a new one has none.
    removalOf: (turnusId: string | null) =>
      turnusId === null
        ? null
        : {
            isConfirming: confirmingRemoval === turnusId,
            isRemoving: remove.isPending,
            onAsk: () => setConfirmingRemoval(turnusId),
            onCancel: () => setConfirmingRemoval(null),
            onConfirm: () =>
              remove.mutate(turnusId, {
                onSuccess: () => {
                  setConfirmingRemoval(null);
                  setSelection(undefined);
                },
              }),
          },
    removalFailed: remove.isError,
    removalErrorCode: remove.isError ? removeErrorCodeOf(remove.error) : null,
  };
}
