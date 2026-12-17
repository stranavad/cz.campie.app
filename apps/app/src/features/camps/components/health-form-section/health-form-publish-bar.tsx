import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { HealthFormPublishImpact } from '@repo/schema/health';
import { czechDate, pragueDateOf } from '@repo/schema/shared';

import { StickyActionBar } from '@/components/sticky-action-bar';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { HealthBuilderStatus } from '@/features/camps/components/health-form-section/use-health-form-builder.hook';
import { cn } from '@/lib/utils';

interface HealthFormPublishBarProps {
  latest: { version: number; publishedAt: string } | null;
  impact: HealthFormPublishImpact;
  isEdited: boolean;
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

export function HealthFormPublishBar({
  latest,
  impact,
  isEdited,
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
  const { t: tCommon } = useTranslation();
  const [isConfirmingDiscard, setConfirmingDiscard] = useState(false);
  const nextVersion = (latest?.version ?? 0) + 1;

  return (
    <>
      <StickyActionBar
        className={cn(
          'flex-col items-stretch gap-2 shadow-float sm:bottom-3',
          hasChanges ? 'border-warning-foreground/25' : undefined,
        )}
      >
        {status === null ? null : (
          <Alert variant="danger" role="alert">
            {t(`healthForm.status.${status}`)}
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm">
          <div className="flex min-w-0 flex-[1_1_18rem] items-center gap-2.5">
            {hasChanges ? (
              <span
                aria-hidden="true"
                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warning"
              >
                <span className="size-2 rounded-full bg-warning-foreground" />
              </span>
            ) : null}
            <span className={cn('min-w-0', hasChanges ? 'font-medium text-foreground' : 'text-muted-foreground')}>
              {latest === null
                ? t('healthForm.unpublished')
                : t(hasChanges ? 'healthForm.latest' : 'healthForm.upToDate', {
                    version: latest.version,
                    date: czechDate(pragueDateOf(new Date(latest.publishedAt))),
                  })}
            </span>
            {isEdited ? <Badge variant="warning">{tCommon('unsaved.badge')}</Badge> : null}
          </div>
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
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSaving || !isEdited}
                onClick={actions.onSave}
              >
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
      </StickyActionBar>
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
    </>
  );
}
