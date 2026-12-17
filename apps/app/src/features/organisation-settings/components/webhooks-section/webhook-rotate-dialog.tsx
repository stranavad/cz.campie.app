import { useTranslation } from 'react-i18next';

import type { Webhook } from '@repo/schema/organisations';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { HttpError } from '@/lib/api';

interface WebhookRotateDialogProps {
  webhook: Webhook | null;
  isRotating: boolean;
  error: Error | null;
  onClose: () => void;
  onConfirm: (webhookId: string) => void;
}

export function WebhookRotateDialog({ webhook, isRotating, error, onClose, onConfirm }: WebhookRotateDialogProps) {
  const { t } = useTranslation('webhooks');
  const errorMessage =
    error === null
      ? null
      : error instanceof HttpError && error.code === 'health_permission_required'
        ? t('rotateDialog.healthRequired')
        : t('rotateDialog.failure');

  return (
    <Dialog open={webhook !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        {webhook === null ? null : (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>{t('rotateDialog.title')}</DialogTitle>
              <DialogDescription>{t('rotateDialog.description', { name: webhook.name })}</DialogDescription>
            </div>

            {errorMessage === null ? null : (
              <Alert variant="danger" role="alert">
                {errorMessage}
              </Alert>
            )}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={onClose} disabled={isRotating}>
                {t('rotateDialog.cancel')}
              </Button>
              <Button type="button" onClick={() => onConfirm(webhook.id)} disabled={isRotating}>
                {t(isRotating ? 'rotateDialog.submitting' : 'rotateDialog.confirm')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
