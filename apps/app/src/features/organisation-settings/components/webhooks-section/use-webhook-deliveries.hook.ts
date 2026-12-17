import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Webhook } from '@repo/schema/organisations';
import type { WebhookDeliveryStatus, WebhookEventType } from '@repo/schema/webhooks';

import { useWebhookDeliveriesQuery } from '@/features/organisation-settings/api/organisation-settings.queries';
import { HttpError } from '@/lib/api';

const KNOWN_REDELIVER_ERRORS = [
  'target_erased',
  'webhook_disabled',
  'health_permission_required',
  'requests_throttled',
  'organisation_not_approved',
] as const;

interface UseWebhookDeliveriesOptions {
  organisationId: string;
  webhook: Webhook | null;
  redeliverError: Error | null;
  onResetNotice: () => void;
}

export function useWebhookDeliveries({
  organisationId,
  webhook,
  redeliverError,
  onResetNotice,
}: UseWebhookDeliveriesOptions) {
  const { t } = useTranslation('webhooks');
  const [statusFilter, setStatusFilterState] = useState<WebhookDeliveryStatus | ''>('');
  const [eventFilter, setEventFilterState] = useState<WebhookEventType | ''>('');

  const query = useWebhookDeliveriesQuery(
    organisationId,
    webhook?.id ?? null,
    {
      ...(statusFilter === '' ? {} : { status: statusFilter }),
      ...(eventFilter === '' ? {} : { eventType: eventFilter }),
    },
    webhook !== null,
  );

  const setStatusFilter = (next: WebhookDeliveryStatus | '') => {
    setStatusFilterState(next);
    onResetNotice();
  };

  const setEventFilter = (next: WebhookEventType | '') => {
    setEventFilterState(next);
    onResetNotice();
  };

  const resetFilters = () => {
    setStatusFilterState('');
    setEventFilterState('');
  };

  const redeliverErrorMessage = (() => {
    if (redeliverError === null) {
      return null;
    }

    if (redeliverError instanceof HttpError) {
      if (redeliverError.status === 429) {
        return t('deliveries.redeliverErrors.requests_throttled');
      }

      const knownCode = KNOWN_REDELIVER_ERRORS.find((code) => code === redeliverError.code);

      if (knownCode !== undefined) {
        return t(`deliveries.redeliverErrors.${knownCode}`);
      }
    }

    return t('deliveries.redeliverErrors.unexpected');
  })();

  return {
    statusFilter,
    setStatusFilter,
    eventFilter,
    setEventFilter,
    resetFilters,
    deliveries: query.data?.pages.flatMap((page) => page.deliveries) ?? [],
    isPending: query.isPending,
    isError: query.isError,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
    redeliverErrorMessage,
  };
}
