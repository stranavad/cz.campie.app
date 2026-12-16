import { useTranslation } from 'react-i18next';

import type { Oddil } from '@repo/schema/oddily';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

interface DeleteOddilDialogProps {
  oddil: Oddil | null;
  memberCount: number;
  isPending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteOddilDialog({
  oddil,
  memberCount,
  isPending,
  errorMessage,
  onClose,
  onConfirm,
}: DeleteOddilDialogProps) {
  const { t } = useTranslation('oddily');

  return (
    <Dialog
      open={oddil !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogTitle>{t('deleteDialog.title')}</DialogTitle>
        {oddil === null ? null : (
          <DialogDescription>
            {memberCount === 0
              ? t('deleteDialog.description_zero', { name: oddil.name })
              : t('deleteDialog.description', { name: oddil.name, count: memberCount })}
          </DialogDescription>
        )}

        {errorMessage === null ? null : (
          <Alert variant="danger" role="alert">
            {errorMessage}
          </Alert>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
            {t('deleteDialog.cancel')}
          </Button>
          <Button type="button" variant="destructive" disabled={isPending} onClick={onConfirm}>
            {isPending ? t('deleteDialog.deleting') : t('deleteDialog.confirm')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
