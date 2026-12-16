import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CodeInput } from '@/components/code-input';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { HttpError } from '@/lib/api';

interface FullExportStepUpDialogProps {
  open: boolean;
  totpEnabled: boolean;
  isSubmitting: boolean;
  error: Error | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (credential: { password?: string; totpCode?: string }) => void;
}

export function FullExportStepUpDialog({
  open,
  totpEnabled,
  isSubmitting,
  error,
  onOpenChange,
  onSubmit,
}: FullExportStepUpDialogProps) {
  const { t } = useTranslation('organisationSettings');
  const [totpCode, setTotpCode] = useState('');
  const [password, setPassword] = useState('');

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setTotpCode('');
      setPassword('');
    }

    onOpenChange(nextOpen);
  };

  const canSubmit = totpEnabled ? totpCode.trim().length === 6 : password.length > 0;

  const handleSubmit = () => {
    if (!canSubmit || isSubmitting) {
      return;
    }

    onSubmit(totpEnabled ? { totpCode: totpCode.trim() } : { password });
  };

  const errorMessage = (() => {
    if (error === null) {
      return null;
    }

    if (error instanceof HttpError) {
      if (error.code === 'step_up_throttled') {
        return t('fullExport.dialog.throttled');
      }

      if (error.code === 'full_export_in_progress') {
        return t('fullExport.dialog.inProgress');
      }

      if (error.code === 'step_up_invalid') {
        return t(totpEnabled ? 'fullExport.dialog.invalidTotp' : 'fullExport.dialog.invalidPassword');
      }
    }

    return t('fullExport.dialog.failure');
  })();

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <div className="flex flex-col gap-1">
          <DialogTitle>{t('fullExport.dialog.title')}</DialogTitle>
          <DialogDescription>
            {t(totpEnabled ? 'fullExport.dialog.descriptionTotp' : 'fullExport.dialog.descriptionPassword')}
          </DialogDescription>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          {totpEnabled ? (
            <Field>
              <FieldLabel htmlFor="full-export-totp">{t('fullExport.dialog.totpLabel')}</FieldLabel>
              <CodeInput
                id="full-export-totp"
                value={totpCode}
                onValueChange={setTotpCode}
                aria-invalid={errorMessage !== null}
              />
            </Field>
          ) : (
            <Field>
              <FieldLabel htmlFor="full-export-password">{t('fullExport.dialog.passwordLabel')}</FieldLabel>
              <Input
                id="full-export-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={errorMessage !== null}
              />
            </Field>
          )}

          {errorMessage === null ? null : (
            <Alert variant="danger" role="alert">
              {errorMessage}
            </Alert>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={isSubmitting}>
              {t('fullExport.dialog.cancel')}
            </Button>
            <Button type="submit" disabled={!canSubmit || isSubmitting}>
              {isSubmitting ? t('fullExport.dialog.submitting') : t('fullExport.dialog.confirm')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
