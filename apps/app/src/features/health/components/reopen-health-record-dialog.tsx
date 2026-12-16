import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { REOPEN_HEALTH_RECORD_NOTE_MAX } from '@repo/schema/health';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';

interface ReopenHealthRecordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  emailEnabled: boolean;
  isPending: boolean;
  errorText: string | null;
  onConfirm: (note: string | null) => void;
}

// Confirmation modal for reopening a Filled Health record, carrying an optional note for Guardians.
export function ReopenHealthRecordDialog({
  open,
  onOpenChange,
  emailEnabled,
  isPending,
  errorText,
  onConfirm,
}: ReopenHealthRecordDialogProps) {
  const { t } = useTranslation('health');
  const noteId = useId();
  const [note, setNote] = useState('');

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setNote('');
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent>
        <DialogTitle>{t('record.reopenDialog.title')}</DialogTitle>
        <DialogDescription>{t('record.reopenDialog.description')}</DialogDescription>
        <p className="text-sm text-muted-foreground">
          {emailEnabled ? t('record.reopenDialog.emailEnabled') : t('record.reopenDialog.emailDisabled')}
        </p>
        <Field>
          <FieldLabel htmlFor={noteId}>{t('record.reopenDialog.noteLabel')}</FieldLabel>
          <Textarea
            id={noteId}
            value={note}
            maxLength={REOPEN_HEALTH_RECORD_NOTE_MAX}
            rows={3}
            placeholder={t('record.reopenDialog.notePlaceholder')}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {errorText === null ? null : (
          <Alert variant="danger" role="alert">
            {errorText}
          </Alert>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
            {t('record.reopenDialog.cancel')}
          </Button>
          <Button
            type="button"
            variant="default"
            disabled={isPending}
            onClick={() => onConfirm(note.trim() === '' ? null : note.trim())}
          >
            {isPending ? t('record.reopenDialog.submitting') : t('record.reopenDialog.confirm')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
