import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { HealthFormPublishImpact } from '@repo/schema/health';
import { czechDate, pragueDateOf } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { HealthBuilderStatus } from '@/features/camps/components/health-form-section/use-health-form-builder.hook';
import { cn } from '@/lib/utils';

interface HealthFormPublishBarProps {
  latest: { version: number; publishedAt: string } | null;
  impact: HealthFormPublishImpact;
  hasChanges: boolean;
  hasDefinitionChanges: boolean;
  status: HealthBuilderStatus;
  canWrite: boolean;
  isSaving: boolean;
  isPreviewing: boolean;
  isConfirmingPublish: boolean;
  onConfirmingPublishChange: (open: boolean) => void;
  onSave: () => void;
  onRequestPublish: () => void;
  onConfirmPublish: () => void;
  onDiscard: () => void;
  onTogglePreview: () => void;
}

const DONE: readonly HealthBuilderStatus[] = ['saved', 'published', 'discarded'];

export function HealthFormPublishBar({
  latest,
  impact,
  hasChanges,
  hasDefinitionChanges,
  status,
  canWrite,
  isSaving,
  isPreviewing,
  isConfirmingPublish,
  ...actions
}: HealthFormPublishBarProps) {
  const { t } = useTranslation('camps');
  const [isConfirmingDiscard, setConfirmingDiscard] = useState(false);
  const isDone = DONE.includes(status);
  const nextVersion = (latest?.version ?? 0) + 1;

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-2xl px-4 py-3 text-sm',
          hasChanges ? 'bg-warning text-warning-foreground' : 'bg-muted text-muted-foreground',
        )}
      >
        <span className="flex-[1_1_18rem]">
          {latest === null
            ? t('healthForm.unpublished')
            : t(hasChanges ? 'healthForm.latest' : 'healthForm.upToDate', {
                version: latest.version,
                date: czechDate(pragueDateOf(new Date(latest.publishedAt))),
              })}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={actions.onTogglePreview}>
          {isPreviewing ? <EyeOffIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
          {isPreviewing ? t('healthForm.hidePreview') : t('healthForm.showPreview')}
        </Button>
        {canWrite && latest !== null && hasDefinitionChanges && !isConfirmingDiscard ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="underline underline-offset-2"
            disabled={isSaving}
            onClick={() => setConfirmingDiscard(true)}
          >
            {t('healthForm.discard')}
          </Button>
        ) : null}
        {canWrite && isConfirmingDiscard ? (
          <>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isSaving}
              onClick={() => {
                setConfirmingDiscard(false);
                actions.onDiscard();
              }}
            >
              {t('healthForm.confirmDiscard')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmingDiscard(false)}>
              {t('healthForm.keepDraft')}
            </Button>
          </>
        ) : null}
        {canWrite ? (
          <>
            <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={actions.onSave}>
              {t('healthForm.saveDraft')}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSaving || !hasDefinitionChanges}
              onClick={actions.onRequestPublish}
            >
              {t('healthForm.publish', { version: nextVersion })}
            </Button>
          </>
        ) : null}
      </div>
      {status === null ? null : (
        <Alert variant={isDone ? 'success' : 'danger'} role={isDone ? 'status' : 'alert'}>
          {t(`healthForm.status.${status}`)}
        </Alert>
      )}
      <Dialog open={isConfirmingPublish} onOpenChange={actions.onConfirmingPublishChange}>
        <DialogContent>
          <DialogTitle>{t('healthForm.publishWarning.title', { version: nextVersion })}</DialogTitle>
          <DialogDescription>
            {t('healthForm.publishWarning.counts', {
              inProgress: impact.inProgressCount,
              filled: impact.filledCount,
            })}
          </DialogDescription>
          <p className="text-sm text-foreground">{t('healthForm.publishWarning.filledStayFilled')}</p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => actions.onConfirmingPublishChange(false)}
            >
              {t('healthForm.publishWarning.cancel')}
            </Button>
            <Button type="button" disabled={isSaving} onClick={actions.onConfirmPublish}>
              {t('healthForm.publishWarning.confirm', { version: nextVersion })}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
