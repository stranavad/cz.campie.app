import { ChevronDownIcon, ChevronUpIcon, RotateCwIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { WebhookDelivery } from '@repo/schema/organisations';
import { czechDateTime } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { deliveryStatusBadgeVariant } from '@/features/organisation-settings/components/webhooks-section/webhook-delivery-status.helper';

interface WebhookDeliveryRowProps {
  delivery: WebhookDelivery;
  canWrite: boolean;
  canRedeliverFull: boolean;
  isRedelivering: boolean;
  onRedeliver: (deliveryId: string) => void;
}

export function WebhookDeliveryRow({
  delivery,
  canWrite,
  canRedeliverFull,
  isRedelivering,
  onRedeliver,
}: WebhookDeliveryRowProps) {
  const { t } = useTranslation('webhooks');
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);

  const hasSnippet = delivery.responseSnippet !== null && delivery.responseSnippet !== '';
  const blockedByHealth = delivery.payloadLevel === 'full' && !canRedeliverFull;

  return (
    <li className="flex flex-col gap-2.5 border-t border-border-subtle p-3.5 first:border-t-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={deliveryStatusBadgeVariant(delivery.status)} dot>
              {t(`deliveryStatuses.${delivery.status}`)}
            </Badge>
            <span className="text-sm font-semibold text-foreground">{t(`events.${delivery.eventType}`)}</span>
            {delivery.httpStatus === null ? null : (
              <Badge variant={delivery.httpStatus >= 200 && delivery.httpStatus < 300 ? 'outline' : 'danger'}>
                {t('lastDelivery.http', { status: delivery.httpStatus })}
              </Badge>
            )}
            {delivery.latencyMs === null ? null : (
              <span className="text-xs text-muted-foreground tabular-nums">
                {t('lastDelivery.latency', { ms: delivery.latencyMs })}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>{czechDateTime(delivery.createdAt)}</span>
            <span>{t('deliveries.attempts', { count: delivery.attempts })}</span>
            <span>{t(`payloadLevels.${delivery.payloadLevel}`)}</span>
            {delivery.includedDownloadUrls ? <span>{t('downloadUrlsBadge')}</span> : null}
            {delivery.nextRetryAt === null ? null : (
              <span>{t('deliveries.nextRetry', { at: czechDateTime(delivery.nextRetryAt) })}</span>
            )}
          </div>

          {delivery.errorCode === null ? null : (
            <p className="text-xs font-medium text-danger-foreground">{t(`deliveryErrors.${delivery.errorCode}`)}</p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? (
              <>
                <ChevronUpIcon aria-hidden="true" className="size-3.5" />
                {t('deliveries.hideDetails')}
              </>
            ) : (
              <>
                <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                {t('deliveries.showDetails')}
              </>
            )}
          </Button>
          {canWrite ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isRedelivering || blockedByHealth}
              title={blockedByHealth ? t('actions.fullHealthTooltip') : undefined}
              onClick={() => onRedeliver(delivery.id)}
            >
              <RotateCwIcon aria-hidden="true" className="size-3.5" />
              {t(isRedelivering ? 'deliveries.redelivering' : 'deliveries.redeliver')}
            </Button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <div id={detailsId} className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/35 p-3 text-xs">
          <code className="font-mono break-all text-muted-foreground">
            {t('deliveries.eventId', { id: delivery.eventId })}
          </code>
          <span className="font-semibold text-foreground">{t('deliveries.responseLabel')}</span>
          {hasSnippet ? (
            <pre className="max-h-40 overflow-auto rounded-xl border border-border bg-card p-2.5 font-mono text-xs whitespace-pre-wrap break-all text-foreground">
              <code>{delivery.responseSnippet}</code>
            </pre>
          ) : (
            <p className="text-muted-foreground">{t('deliveries.noResponseBody')}</p>
          )}
        </div>
      ) : null}
    </li>
  );
}
