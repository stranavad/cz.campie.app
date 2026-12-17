import { useEffect, useId } from 'react';

import { useUnsavedStore } from '@/core/unsaved/unsaved.context';

export interface UseUnsavedEntryOptions {
  id?: string;
  label?: string;
  saveLabel?: string;
  isDirty: boolean;
  isSaving?: boolean;
  canSave?: boolean;
  // Set when a form renders its own sticky bar (e.g. versioned form builders) and only wants the leave guard.
  hideBar?: boolean;
  onSave: () => void | Promise<unknown>;
  onDiscard?: () => void;
}

// Registers a form or editor with the layout's UnsavedDock so dirty state stays visible regardless of scroll
// position and blocks accidental navigation away. UnsavedStore suppresses notifications when only callback
// identities change, so keeping fresh handlers in sync triggers no extra renders.
export function useUnsavedEntry({
  id,
  label,
  saveLabel,
  isDirty,
  isSaving = false,
  canSave = true,
  hideBar = false,
  onSave,
  onDiscard,
}: UseUnsavedEntryOptions) {
  const store = useUnsavedStore();
  const generatedId = useId();
  const entryId = id ?? generatedId;

  useEffect(() => {
    if (store === null) {
      return;
    }

    store.upsert({
      id: entryId,
      label,
      saveLabel,
      isDirty,
      isSaving,
      canSave,
      hideBar,
      onSave,
      onDiscard,
    });
  }, [store, entryId, label, saveLabel, isDirty, isSaving, canSave, hideBar, onSave, onDiscard]);

  useEffect(() => {
    if (store === null) {
      return;
    }

    return () => {
      store.remove(entryId);
    };
  }, [store, entryId]);
}
