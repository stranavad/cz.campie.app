import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDate, pragueDateOf } from '@repo/schema/shared';

import { StickyActionBar } from '@/components/sticky-action-bar';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { BuilderStatus } from '@/features/camps/components/registration-form-section/use-registration-form-builder.hook';
import { cn } from '@/lib/utils';

interface PublishBarProps {
  // The version guardians see; null before the first publish.
  latest: { version: number; publishedAt: string } | null;
  // Local edits not yet saved to the server draft.
  isEdited: boolean;
  // Whether anything differs from that version, saved or not.
  hasChanges: boolean;
  status: BuilderStatus;
  canWrite: boolean;
  isSaving: boolean;
  isPreviewing: boolean;
  onSave: () => void;
  onPublish: () => void;
  onDiscard: () => void;
  onTogglePreview: () => void;
}

// Sticky bottom bar over the whole draft: shows published version, highlights unsaved local edits or a
// pending draft, and keeps Preview, Discard, Save draft and Publish always visible while scrolling.
export function PublishBar({
  latest,
  isEdited,
  hasChanges,
  status,
  canWrite,
  isSaving,
  isPreviewing,
  ...actions
}: PublishBarProps) {
  const { t } = useTranslation('camps');
  const { t: tCommon } = useTranslation();
  const [isConfirmingDiscard, setConfirmingDiscard] = useState(false);
  const nextVersion = (latest?.version ?? 0) + 1;

  return (
    <StickyActionBar
      className={cn(
        'flex-col items-stretch gap-2 shadow-float sm:bottom-3',
        hasChanges ? 'border-warning-foreground/25' : undefined,
      )}
    >
      {status === null ? null : (
        <Alert variant="danger" role="alert">
          {t(`registrationForm.status.${status}`)}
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
              ? t('registrationForm.unpublished')
              : t(hasChanges ? 'registrationForm.latest' : 'registrationForm.upToDate', {
                  version: latest.version,
                  date: czechDate(pragueDateOf(new Date(latest.publishedAt))),
                })}
          </span>
          {isEdited ? <Badge variant="warning">{tCommon('unsaved.badge')}</Badge> : null}
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={actions.onTogglePreview}>
          {isPreviewing ? <EyeOffIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
          {isPreviewing ? t('registrationForm.hidePreview') : t('registrationForm.showPreview')}
        </Button>
        {canWrite && latest !== null && hasChanges && !isConfirmingDiscard ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="underline underline-offset-2"
            disabled={isSaving}
            onClick={() => setConfirmingDiscard(true)}
          >
            {t('registrationForm.discard')}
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
              {t('registrationForm.confirmDiscard')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmingDiscard(false)}>
              {t('registrationForm.keepDraft')}
            </Button>
          </>
        ) : null}
        {canWrite ? (
          <>
            <Button type="button" variant="outline" size="sm" disabled={isSaving || !isEdited} onClick={actions.onSave}>
              {t('registrationForm.saveDraft')}
            </Button>
            <Button type="button" size="sm" disabled={isSaving || !hasChanges} onClick={actions.onPublish}>
              {t('registrationForm.publish', { version: nextVersion })}
            </Button>
          </>
        ) : null}
      </div>
    </StickyActionBar>
  );
}
