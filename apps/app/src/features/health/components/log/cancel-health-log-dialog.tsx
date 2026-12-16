import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { HEALTH_LOG_CANCEL_REASON_MAX } from '@repo/schema/health';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type CancelPreset = 'wrongChild' | 'duplicate' | 'other';

const CANCEL_PRESETS: readonly CancelPreset[] = ['wrongChild', 'duplicate', 'other'];

interface CancelHealthLogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: 'incident' | 'tick';
  sharedWithGuardians?: boolean;
  isPending: boolean;
  errorText: string | null;
  canRetry: boolean;
  onConfirm: (reason: string) => void;
}

// Calm soft-cancellation dialog with 1-tap reason chips (Zapsáno jinému dítěti, Duplicitní záznam, Jiný důvod).
export function CancelHealthLogDialog({
  open,
  onOpenChange,
  kind,
  sharedWithGuardians = false,
  isPending,
  errorText,
  canRetry,
  onConfirm,
}: CancelHealthLogDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        {open ? (
          <CancelHealthLogDialogBody
            kind={kind}
            sharedWithGuardians={sharedWithGuardians}
            isPending={isPending}
            errorText={errorText}
            canRetry={canRetry}
            onClose={() => onOpenChange(false)}
            onConfirm={onConfirm}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface CancelHealthLogDialogBodyProps {
  kind: 'incident' | 'tick';
  sharedWithGuardians: boolean;
  isPending: boolean;
  errorText: string | null;
  canRetry: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

function CancelHealthLogDialogBody({
  kind,
  sharedWithGuardians,
  isPending,
  errorText,
  canRetry,
  onClose,
  onConfirm,
}: CancelHealthLogDialogBodyProps) {
  const { t } = useTranslation('health');
  const [selectedPreset, setSelectedPreset] = useState<CancelPreset | null>(null);
  const [reason, setReason] = useState('');
  const textareaId = useId();

  function handleSelectPreset(preset: CancelPreset) {
    setSelectedPreset(preset);

    if (preset === 'other') {
      setReason('');
      return;
    }

    setReason(t(`log.cancelDialog.presets.${preset}`));
  }

  const trimmed = reason.trim();

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <DialogTitle>{t('log.cancelDialog.title')}</DialogTitle>
        <DialogDescription>
          {kind === 'tick' ? t('log.cancelDialog.tickDescription') : t('log.cancelDialog.incidentDescription')}
        </DialogDescription>
      </div>

      {kind === 'incident' && sharedWithGuardians ? (
        <Alert variant="warning">{t('log.cancelDialog.guardianHideNotice')}</Alert>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {CANCEL_PRESETS.map((preset) => {
          const active = selectedPreset === preset;

          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              disabled={isPending}
              onClick={() => handleSelectPreset(preset)}
              className={cn(
                'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3.5 text-sm font-semibold transition-colors disabled:opacity-50',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-control bg-card text-foreground hover:bg-muted',
              )}
            >
              {t(`log.cancelDialog.presets.${preset}`)}
            </button>
          );
        })}
      </div>

      <Field>
        <FieldLabel htmlFor={textareaId}>{t('log.cancelDialog.reasonLabel')}</FieldLabel>
        <Textarea
          id={textareaId}
          rows={3}
          value={reason}
          maxLength={HEALTH_LOG_CANCEL_REASON_MAX}
          placeholder={t('log.cancelDialog.reasonPlaceholder')}
          disabled={isPending}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>

      {errorText === null ? null : (
        <Alert variant="danger" role="alert">
          {errorText}
        </Alert>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
          {t('log.cancelDialog.cancel')}
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={isPending || trimmed === ''}
          onClick={() => onConfirm(trimmed)}
        >
          {isPending ? t('log.cancelDialog.submitting') : canRetry ? t('log.retry') : t('log.cancelDialog.confirm')}
        </Button>
      </div>
    </>
  );
}
