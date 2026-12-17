import { useTranslation } from 'react-i18next';

import type { Webhook } from '@repo/schema/organisations';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

interface WebhookDeleteDialogProps {
  webhook: Webhook | null;
  isDeleting: boolean;
  error: Error | null;
  onClose: () => void;
  onConfirm: (webhookId: string) => void;
}

export function WebhookDeleteDialog({ webhook, isDeleting, error, onClose, onConfirm }: WebhookDeleteDialogProps) {
  const { t } = useTranslation('webhooks');

  return (
    <Dialog open={webhook !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        {webhook === null ? null : (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>{t('deleteDialog.title')}</DialogTitle>
              <DialogDescription>{t('deleteDialog.description', { name: webhook.name })}</DialogDescription>
            </div>

            {error === null ? null : (
              <Alert variant="danger" role="alert">
                {t('deleteDialog.failure')}
              </Alert>
            )}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={onClose} disabled={isDeleting}>
                {t('deleteDialog.cancel')}
              </Button>
              <Button type="button" variant="destructive" onClick={() => onConfirm(webhook.id)} disabled={isDeleting}>
                {t(isDeleting ? 'deleteDialog.submitting' : 'deleteDialog.confirm')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
