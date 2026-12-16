import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MAX_ODDIL_NAME_LENGTH } from '@repo/schema/oddily';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

interface OddilFormDialogProps {
  mode: 'create' | 'rename';
  open: boolean;
  initialName: string;
  isPending: boolean;
  errorMessage: string | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => void;
}

export function OddilFormDialog({
  mode,
  open,
  initialName,
  isPending,
  errorMessage,
  onOpenChange,
  onSubmit,
}: OddilFormDialogProps) {
  const { t } = useTranslation('oddily');
  const inputId = useId();
  const [name, setName] = useState(initialName);
  const [submitted, setSubmitted] = useState(false);

  const trimmed = name.trim();
  const validationError =
    trimmed === ''
      ? t('formDialog.nameRequired')
      : trimmed.length > MAX_ODDIL_NAME_LENGTH
        ? t('formDialog.nameTooLong', { max: MAX_ODDIL_NAME_LENGTH })
        : null;

  const handleSubmit = () => {
    setSubmitted(true);

    if (validationError !== null) {
      return;
    }

    onSubmit(trimmed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{t(mode === 'create' ? 'formDialog.createTitle' : 'formDialog.renameTitle')}</DialogTitle>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          <Field>
            <FieldLabel htmlFor={inputId}>{t('formDialog.nameLabel')}</FieldLabel>
            <Input
              id={inputId}
              maxLength={MAX_ODDIL_NAME_LENGTH}
              value={name}
              placeholder={t('formDialog.namePlaceholder')}
              aria-invalid={submitted && validationError !== null}
              onChange={(event) => setName(event.target.value)}
            />
            {submitted && validationError !== null ? <FieldError>{validationError}</FieldError> : null}
          </Field>

          {errorMessage === null ? null : (
            <Alert variant="danger" role="alert">
              {errorMessage}
            </Alert>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              {t('formDialog.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending
                ? t(mode === 'create' ? 'formDialog.creating' : 'formDialog.renaming')
                : t(mode === 'create' ? 'formDialog.createSubmit' : 'formDialog.renameSubmit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
