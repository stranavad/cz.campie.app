import { useBlocker } from '@tanstack/react-router';
import { RotateCcwIcon } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { UnsavedEntry } from '@/core/unsaved/unsaved-store';
import { useUnsavedStore } from '@/core/unsaved/unsaved.context';
import { cn } from '@/lib/utils';

interface UnsavedDockProps {
  variant?: 'default' | 'brand';
  className?: string;
}

const EMPTY_ENTRIES: readonly UnsavedEntry[] = [];

function noopSubscribe() {
  return () => {};
}

function readCampParam(search: unknown): unknown {
  if (typeof search === 'object' && search !== null && 'tabor' in search) {
    return (search as { tabor?: unknown }).tabor;
  }

  return undefined;
}

// Single bottom sticky bar for all dirty forms in the active shell, plus the route leave guard and Cmd/Ctrl+S
// shortcut. Sticky inside <main> so it aligns with the content column, never overlaps the sidebar, and stays
// visible regardless of scroll depth.
export function UnsavedDock({ variant = 'default', className }: UnsavedDockProps) {
  const { t } = useTranslation();
  const store = useUnsavedStore();

  const entries = useSyncExternalStore(
    store === null ? noopSubscribe : store.subscribe,
    store === null ? () => EMPTY_ENTRIES : store.getSnapshot,
  );

  const dirtyEntries = entries.filter((entry) => entry.isDirty);
  const barEntries = dirtyEntries.filter((entry) => !entry.hideBar);
  const hasDirty = dirtyEntries.length > 0;
  const hasBar = barEntries.length > 0;
  const isSaving = barEntries.some((entry) => entry.isSaving);
  const canSaveAll = barEntries.every((entry) => entry.canSave);
  const canDiscardAll = barEntries.some((entry) => entry.onDiscard !== undefined);

  const handleSave = () => {
    if (isSaving || !canSaveAll || !hasBar) {
      return;
    }

    for (const entry of barEntries) {
      void entry.onSave();
    }
  };

  const handleDiscard = () => {
    if (isSaving || !hasBar) {
      return;
    }

    for (const entry of barEntries) {
      entry.onDiscard?.();
    }
  };

  useEffect(() => {
    if (!hasBar) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        handleSave();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      if (!hasDirty) {
        return false;
      }

      if (current.pathname !== next.pathname) {
        return true;
      }

      // Switching Camps on /platform/tabory remounts all sections; switching tabs within the same Camp keeps them.
      return readCampParam(current.search) !== readCampParam(next.search);
    },
    enableBeforeUnload: () => hasDirty,
    withResolver: true,
  });

  const single = barEntries.length === 1 ? barEntries[0] : undefined;
  const labels = barEntries.map((entry) => entry.label).filter((label): label is string => Boolean(label));
  const saveText = isSaving
    ? t('unsaved.saving')
    : single?.saveLabel !== undefined
      ? single.saveLabel
      : barEntries.length > 1
        ? t('unsaved.saveAll')
        : t('unsaved.save');

  return (
    <>
      {hasBar ? (
        <section
          aria-label={t('unsaved.title')}
          className={cn(
            'sticky bottom-0 z-30 -mx-4 mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-warning-foreground/20 bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-float sm:bottom-3 sm:mx-0 sm:rounded-3xl sm:border sm:px-5 sm:py-3',
            className,
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warning"
            >
              <span className="size-2 rounded-full bg-warning-foreground" />
            </span>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
              <span className="font-semibold text-foreground">
                {barEntries.length > 1 ? t('unsaved.titleCount', { count: barEntries.length }) : t('unsaved.title')}
              </span>
              {labels.length > 0 ? <span className="truncate text-muted-foreground">{labels.join(', ')}</span> : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {canDiscardAll ? (
              <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={handleDiscard}>
                <RotateCcwIcon aria-hidden="true" className="size-3.5" />
                {barEntries.length > 1 ? t('unsaved.discardAll') : t('unsaved.discard')}
              </Button>
            ) : null}
            <Button type="button" variant={variant} size="sm" disabled={isSaving || !canSaveAll} onClick={handleSave}>
              {saveText}
            </Button>
          </div>
        </section>
      ) : null}

      <Dialog open={blocker.status === 'blocked'} onOpenChange={(open) => !open && blocker.reset?.()}>
        <DialogContent>
          <DialogTitle>{t('unsaved.leaveDialog.title')}</DialogTitle>
          <DialogDescription>{t('unsaved.leaveDialog.description')}</DialogDescription>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => blocker.reset?.()}>
              {t('unsaved.leaveDialog.stay')}
            </Button>
            <Button type="button" variant={variant} onClick={() => blocker.proceed?.()}>
              {t('unsaved.leaveDialog.leave')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
