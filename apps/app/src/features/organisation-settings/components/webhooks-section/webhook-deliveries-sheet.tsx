import { Link } from '@tanstack/react-router';
import { HistoryIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Webhook } from '@repo/schema/organisations';
import { WEBHOOK_DELIVERY_STATUSES, WEBHOOK_EVENT_TYPES } from '@repo/schema/webhooks';

import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useWebhookDeliveries } from '@/features/organisation-settings/components/webhooks-section/use-webhook-deliveries.hook';
import { WebhookDeliveryRow } from '@/features/organisation-settings/components/webhooks-section/webhook-delivery-row';

interface WebhookDeliveriesSheetProps {
  organisationId: string;
  webhook: Webhook | null;
  canWrite: boolean;
  canUseFull: boolean;
  canOpenAuditLog: boolean;
  isRedelivering: boolean;
  redeliveringId: string | null;
  redeliverError: Error | null;
  redeliverSuccess: boolean;
  onResetNotice: () => void;
  onClose: () => void;
  onRedeliver: (webhookId: string, deliveryId: string) => void;
}

// 14-day metadata-only Delivery log modal with status/event filters, cursor pagination, manual retry,
// and direct jump to the permanent Audit log filtered to Webhook actions for Owners.
export function WebhookDeliveriesSheet({
  organisationId,
  webhook,
  canWrite,
  canUseFull,
  canOpenAuditLog,
  isRedelivering,
  redeliveringId,
  redeliverError,
  redeliverSuccess,
  onResetNotice,
  onClose,
  onRedeliver,
}: WebhookDeliveriesSheetProps) {
  const { t } = useTranslation('webhooks');
  const log = useWebhookDeliveries({ organisationId, webhook, redeliverError, onResetNotice });

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      log.resetFilters();
      onClose();
    }
  };

  return (
    <Dialog open={webhook !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl">
        {webhook === null ? null : (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex flex-col gap-1">
                <DialogTitle>{t('deliveries.title', { name: webhook.name })}</DialogTitle>
                <DialogDescription>{t('deliveries.description')}</DialogDescription>
              </div>
              {canOpenAuditLog ? (
                <Link
                  to="/platform/historie"
                  search={{ area: 'webhooks' }}
                  onClick={() => handleOpenChange(false)}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  <HistoryIcon aria-hidden="true" className="size-3.5" />
                  {t('deliveries.openAuditLog')}
                </Link>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label={t('deliveries.filterStatus')}
                variant="chip"
                value={log.statusFilter}
                onValueChange={log.setStatusFilter}
                options={[
                  { value: '' as const, label: t('deliveries.allStatuses') },
                  ...WEBHOOK_DELIVERY_STATUSES.map((status) => ({
                    value: status,
                    label: t(`deliveryStatuses.${status}`),
                  })),
                ]}
              />
              <Select
                aria-label={t('deliveries.filterEvent')}
                variant="chip"
                value={log.eventFilter}
                onValueChange={log.setEventFilter}
                options={[
                  { value: '' as const, label: t('deliveries.allEvents') },
                  ...WEBHOOK_EVENT_TYPES.map((eventType) => ({
                    value: eventType,
                    label: t(`events.${eventType}`),
                  })),
                ]}
              />
            </div>

            {redeliverSuccess ? <Alert variant="success">{t('deliveries.redeliverSuccess')}</Alert> : null}
            {log.redeliverErrorMessage === null ? null : (
              <Alert variant="danger" role="alert">
                {log.redeliverErrorMessage}
              </Alert>
            )}

            {log.isPending ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-16 rounded-2xl" />
                <Skeleton className="h-16 rounded-2xl" />
                <Skeleton className="h-16 rounded-2xl" />
              </div>
            ) : log.isError ? (
              <Alert variant="danger" role="alert">
                {t('deliveries.loadError')}
              </Alert>
            ) : log.deliveries.length === 0 ? (
              <p className="rounded-2xl border border-border bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">
                {t('deliveries.empty')}
              </p>
            ) : (
              <ul className="overflow-hidden rounded-2xl border border-border bg-card">
                {log.deliveries.map((delivery) => (
                  <WebhookDeliveryRow
                    key={delivery.id}
                    delivery={delivery}
                    canWrite={canWrite}
                    canRedeliverFull={canUseFull}
                    isRedelivering={isRedelivering && redeliveringId === delivery.id}
                    onRedeliver={(deliveryId) => onRedeliver(webhook.id, deliveryId)}
                  />
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div>
                {log.hasNextPage ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={log.isFetchingNextPage}
                    onClick={log.loadMore}
                  >
                    {t(log.isFetchingNextPage ? 'deliveries.loadingMore' : 'deliveries.loadMore')}
                  </Button>
                ) : null}
              </div>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                {t('deliveries.close')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
