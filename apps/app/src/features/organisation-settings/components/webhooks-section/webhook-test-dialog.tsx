import { useTranslation } from 'react-i18next';

import type { TestWebhookResponse, Webhook } from '@repo/schema/organisations';
import type { WebhookEventType } from '@repo/schema/webhooks';

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { WebhookTestForm } from '@/features/organisation-settings/components/webhooks-section/webhook-test-form';

interface WebhookTestDialogProps {
  webhook: Webhook | null;
  isSending: boolean;
  result: TestWebhookResponse | null;
  error: Error | null;
  onClose: () => void;
  onSend: (webhookId: string, eventType: WebhookEventType) => void;
}

// Interactive synchronous Test webhook dialog showing real-time HTTP status, latency and snippet.
export function WebhookTestDialog({ webhook, isSending, result, error, onClose, onSend }: WebhookTestDialogProps) {
  const { t } = useTranslation('webhooks');

  return (
    <Dialog open={webhook !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-xl">
        {webhook === null ? null : (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>{t('testDialog.title', { name: webhook.name })}</DialogTitle>
              <DialogDescription>{t('testDialog.description')}</DialogDescription>
            </div>
            <WebhookTestForm
              key={webhook.id}
              webhook={webhook}
              isSending={isSending}
              result={result}
              error={error}
              onClose={onClose}
              onSend={onSend}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
