import { SendIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TestWebhookResponse, Webhook } from '@repo/schema/organisations';
import type { WebhookEventType } from '@repo/schema/webhooks';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { HttpError } from '@/lib/api';

export interface WebhookTestFormProps {
  webhook: Webhook;
  isSending: boolean;
  result: TestWebhookResponse | null;
  error: Error | null;
  onClose: () => void;
  onSend: (webhookId: string, eventType: WebhookEventType) => void;
}

export function WebhookTestForm({ webhook, isSending, result, error, onClose, onSend }: WebhookTestFormProps) {
  const { t } = useTranslation('webhooks');
  const selectId = useId();
  const [eventType, setEventType] = useState<WebhookEventType>('webhook.test');

  const eventOptions: WebhookEventType[] = ['webhook.test', ...webhook.events];

  const errorMessage = (() => {
    if (error === null) {
      return null;
    }

    if (error instanceof HttpError && (error.code === 'requests_throttled' || error.status === 429)) {
      return t('testDialog.errors.requests_throttled');
    }

    return t('testDialog.errors.unexpected');
  })();

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-border bg-muted/30 px-3.5 py-2.5 font-mono text-xs break-all text-muted-foreground">
        {webhook.url}
      </div>

      <Field>
        <FieldLabel htmlFor={selectId}>{t('testDialog.eventLabel')}</FieldLabel>
        <Select
          id={selectId}
          value={eventType}
          onValueChange={setEventType}
          options={eventOptions.map((item) => ({
            value: item,
            label: t(`events.${item}`),
          }))}
        />
      </Field>

      <div>
        <Button type="button" disabled={isSending} onClick={() => onSend(webhook.id, eventType)}>
          <SendIcon aria-hidden="true" className="size-4" />
          {t(isSending ? 'testDialog.sending' : 'testDialog.send')}
        </Button>
      </div>

      {errorMessage === null ? null : (
        <Alert variant="danger" role="alert">
          {errorMessage}
        </Alert>
      )}

      {result === null ? null : (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/30 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={result.ok ? 'success' : 'danger'} dot>
              {t(result.ok ? 'testDialog.resultSuccess' : 'testDialog.resultFailure')}
            </Badge>
            {result.httpStatus === null ? null : (
              <Badge variant={result.ok ? 'outline' : 'danger'}>
                {t('lastDelivery.http', { status: result.httpStatus })}
              </Badge>
            )}
            <Badge variant="neutral">{t('lastDelivery.latency', { ms: result.latencyMs })}</Badge>
          </div>

          <div className="grid grid-cols-1 gap-2 text-xs text-muted-foreground sm:grid-cols-2">
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-foreground">{t('testDialog.eventId')}</span>
              <code className="font-mono break-all">{result.eventId}</code>
            </div>
            {result.errorCode === null ? null : (
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold text-foreground">{t('testDialog.errorLabel')}</span>
                <span className="text-danger-foreground">{t(`deliveryErrors.${result.errorCode}`)}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">{t('testDialog.responseSnippet')}</span>
            {result.responseSnippet === null || result.responseSnippet === '' ? (
              <p className="text-xs text-muted-foreground">{t('testDialog.responseEmpty')}</p>
            ) : (
              <pre className="max-h-48 overflow-auto rounded-xl border border-border bg-card p-3 font-mono text-xs whitespace-pre-wrap break-all text-foreground">
                <code>{result.responseSnippet}</code>
              </pre>
            )}
          </div>
        </div>
      )}

      <div className="flex justify-end pt-1">
        <Button type="button" variant="outline" onClick={onClose}>
          {t('testDialog.close')}
        </Button>
      </div>
    </div>
  );
}
