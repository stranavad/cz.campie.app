import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

interface ConfirmSendDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subject: string;
  recipientCount: number;
  undeliverableCount: number;
  isPending: boolean;
  onConfirm: () => void;
}

export function ConfirmSendDialog({
  open,
  onOpenChange,
  subject,
  recipientCount,
  undeliverableCount,
  isPending,
  onConfirm,
}: ConfirmSendDialogProps) {
  const { t } = useTranslation('turnusMessages');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{t('confirm.title')}</DialogTitle>
        <DialogDescription>{t('confirm.description', { subject, count: recipientCount })}</DialogDescription>
        {undeliverableCount > 0 ? (
          <Alert variant="warning">{t('confirm.undeliverableReminder', { count: undeliverableCount })}</Alert>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <DialogClose render={<Button type="button" variant="outline" disabled={isPending} />}>
            {t('confirm.cancel')}
          </DialogClose>
          <Button type="button" disabled={isPending} onClick={onConfirm}>
            {isPending ? t('compose.sending') : t('confirm.confirm')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
