import type { WebhookDeliveryStatus } from '@repo/schema/webhooks';

export function deliveryStatusBadgeVariant(status: WebhookDeliveryStatus) {
  switch (status) {
    case 'delivered':
      return 'success' as const;
    case 'retrying':
    case 'pending':
      return 'warning' as const;
    case 'failed':
      return 'danger' as const;
    case 'cancelled':
      return 'neutral' as const;
  }
}
