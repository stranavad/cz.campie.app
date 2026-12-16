import { AlertTriangleIcon, ShieldCheckIcon, Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { IMMEDIATE_CLEANUP_CATEGORIES, STATUTORY_CLEANUP_CATEGORIES, type CleanupCategory } from '@repo/schema/camps';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import { Alert, AlertContent } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useTurnusCleanupCard } from '@/features/camps/components/turnus-section/use-turnus-cleanup-card.hook';
import { cn } from '@/lib/utils';

interface TurnusCleanupCardProps {
  organisationId: string;
  turnusId: string;
}

// Owner-only Post-Turnus data cleanup card: visually separates immediate post-Turnus cleanup from the
// 6-month statutory retention categories, reassures about accounting data and logs every cleanup run.
export function TurnusCleanupCard({ organisationId, turnusId }: TurnusCleanupCardProps) {
  const { t } = useTranslation('camps');
  const cleanup = useTurnusCleanupCard(organisationId, turnusId);

  if (cleanup.isLoading) {
    return null;
  }

  if (cleanup.isError || cleanup.preview === undefined) {
    return (
      <Card>
        <CardTitle>{t('turnus.cleanup.title')}</CardTitle>
        <Alert variant="danger" role="alert">
          {t('turnus.cleanup.loadError')}
        </Alert>
      </Card>
    );
  }

  const { preview } = cleanup;

  if (!preview.finished) {
    return null;
  }

  const retainDate = czechDate(preview.statutoryRetainUntil);

  const renderCategory = (category: CleanupCategory) => {
    const count = preview.counts[category];
    const isEmpty = count === 0;
    const checked = cleanup.selectedSet.has(category);
    const controlId = `turnus-cleanup-${turnusId}-${category}`;

    return (
      <label
        key={category}
        htmlFor={controlId}
        className={cn(
          'flex min-h-11 items-start gap-3 rounded-2xl border border-border-subtle px-3.5 py-3 transition-colors',
          isEmpty ? 'opacity-60' : 'cursor-pointer hover:border-control',
          checked && !isEmpty && 'border-border bg-muted/40',
        )}
      >
        <Checkbox
          id={controlId}
          checked={checked}
          disabled={isEmpty || cleanup.isRunning}
          onCheckedChange={() => cleanup.toggle(category)}
          className="mt-0.5"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold">{t(`turnus.cleanup.categories.${category}.label`)}</span>
            <Badge variant={isEmpty ? 'faint' : 'neutral'}>{t('turnus.cleanup.count', { count })}</Badge>
          </span>
          <span className="text-xs leading-snug text-muted-foreground">
            {t(`turnus.cleanup.categories.${category}.description`)}
          </span>
        </span>
      </label>
    );
  };

  return (
    <Card className="gap-5">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('turnus.cleanup.title')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t('turnus.cleanup.subtitle', { endDate: czechDate(preview.endDate) })}
        </p>
      </div>

      <Alert variant="info">
        <ShieldCheckIcon aria-hidden="true" />
        <AlertContent>{t('turnus.cleanup.reassurance')}</AlertContent>
      </Alert>

      <section className="flex flex-col gap-2.5">
        <h3 className="text-sm font-bold">{t('turnus.cleanup.immediateTitle')}</h3>
        <div className="flex flex-col gap-2">{IMMEDIATE_CLEANUP_CATEGORIES.map(renderCategory)}</div>
      </section>

      <section className="flex flex-col gap-2.5 border-t border-border-subtle pt-4">
        <h3 className="text-sm font-bold">{t('turnus.cleanup.statutoryTitle', { date: retainDate })}</h3>
        {preview.beforeStatutoryDeadline ? (
          <Alert variant="warning">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertContent>{t('turnus.cleanup.statutoryWarning', { date: retainDate })}</AlertContent>
          </Alert>
        ) : (
          <p className="text-xs text-muted-foreground">{t('turnus.cleanup.statutoryElapsed', { date: retainDate })}</p>
        )}
        <div className="flex flex-col gap-2">{STATUTORY_CLEANUP_CATEGORIES.map(renderCategory)}</div>
      </section>

      {!cleanup.hasAnyRemaining ? (
        <p className="rounded-2xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">
          {t('turnus.cleanup.nothingLeft')}
        </p>
      ) : null}

      {cleanup.hasSucceeded ? (
        <output className="block">
          <Alert variant="success">{t('turnus.cleanup.done')}</Alert>
        </output>
      ) : null}

      {cleanup.hasFailed ? (
        <Alert variant="danger" role="alert">
          {cleanup.isNotFinishedError ? t('turnus.cleanup.notFinished') : t('turnus.cleanup.failed')}
        </Alert>
      ) : null}

      <div className="flex justify-end border-t border-border-subtle pt-4">
        <Button
          type="button"
          variant="destructive"
          disabled={cleanup.selected.length === 0 || cleanup.isRunning}
          onClick={cleanup.openConfirm}
        >
          <Trash2Icon aria-hidden="true" />
          {cleanup.isRunning
            ? t('turnus.cleanup.running')
            : t('turnus.cleanup.submit', { count: cleanup.selected.length })}
        </Button>
      </div>

      {preview.history.length === 0 ? null : (
        <section className="flex flex-col gap-2 border-t border-border-subtle pt-4">
          <h3 className="text-sm font-bold">{t('turnus.cleanup.historyTitle')}</h3>
          <ul className="flex flex-col gap-2">
            {preview.history.map((run) => (
              <li
                key={run.id}
                className="flex flex-col gap-1 rounded-2xl bg-muted/60 px-3.5 py-2.5 text-xs text-muted-foreground"
              >
                <span className="font-semibold text-foreground">
                  {t('turnus.cleanup.historyEntry', {
                    date: czechDateTime(run.clearedAt),
                    by: run.clearedByName ?? t('turnus.cleanup.unknownAdmin'),
                  })}
                </span>
                <span>
                  {run.categories.map((category) => t(`turnus.cleanup.categories.${category}.label`)).join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog
        open={cleanup.isConfirmOpen}
        onOpenChange={(open) => (open ? cleanup.openConfirm() : cleanup.closeConfirm())}
      >
        <DialogContent>
          <DialogTitle>{t('turnus.cleanup.confirmTitle')}</DialogTitle>
          <DialogDescription>{t('turnus.cleanup.confirmIntro', { turnus: preview.turnusName })}</DialogDescription>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {cleanup.selected.map((category) => (
              <li key={category}>
                {t('turnus.cleanup.confirmItem', {
                  label: t(`turnus.cleanup.categories.${category}.label`),
                  count: t('turnus.cleanup.count', { count: preview.counts[category] }),
                })}
              </li>
            ))}
          </ul>
          {cleanup.hasEarlyStatutorySelected ? (
            <Alert variant="warning">
              <AlertTriangleIcon aria-hidden="true" />
              <AlertContent>{t('turnus.cleanup.confirmEarlyWarning', { date: retainDate })}</AlertContent>
            </Alert>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" disabled={cleanup.isRunning} onClick={cleanup.closeConfirm}>
              {t('turnus.cleanup.confirmCancel')}
            </Button>
            <Button type="button" variant="destructive" disabled={cleanup.isRunning} onClick={cleanup.run}>
              {cleanup.isRunning ? t('turnus.cleanup.running') : t('turnus.cleanup.confirmRun')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
