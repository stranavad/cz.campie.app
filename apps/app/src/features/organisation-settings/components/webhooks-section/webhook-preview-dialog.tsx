import { useTranslation } from 'react-i18next';

import type { Webhook } from '@repo/schema/organisations';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { WebhookPayloadPreview } from '@/features/organisation-settings/components/webhooks-section/webhook-payload-preview';

interface WebhookPreviewDialogProps {
  webhook: Webhook | null;
  onClose: () => void;
}

// Standalone read-only Payload Preview modal so Owners and read-only Support operators can inspect JSON & TS.
export function WebhookPreviewDialog({ webhook, onClose }: WebhookPreviewDialogProps) {
  const { t } = useTranslation('webhooks');

  return (
    <Dialog open={webhook !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-w-3xl">
        {webhook === null ? null : (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>{t('preview.dialogTitle', { name: webhook.name })}</DialogTitle>
              <DialogDescription>{t('preview.dialogDescription')}</DialogDescription>
            </div>

            <WebhookPayloadPreview
              events={webhook.events}
              payloadLevel={webhook.payloadLevel}
              includeDownloadUrls={webhook.includeDownloadUrls}
            />

            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={onClose}>
                {t('preview.close')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
