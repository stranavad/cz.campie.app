import { z } from 'zod';

import { defineJob, WEBHOOK_BACKOFF_TYPE, WEBHOOK_RETRY_DELAYS_MS } from '../../../core/jobs/job.ts';

// 1 initial delivery + 8 exponential retries (30s, 2m, 10m, 30m, 1h, 3h, 6h, 12h ~= 23h total).
export const MAX_WEBHOOK_DELIVERY_ATTEMPTS = WEBHOOK_RETRY_DELAYS_MS.length + 1;

// Immediately alerts one Owner whenever a Webhook is configured with payloadLevel: 'full' or includeDownloadUrls: true.
// Payload contains IDs and flags only (never PII, URLs, or secrets in Redis).
export const sendWebhookSensitiveEnabledAlertJob = defineJob({
  name: 'organisations.webhook-sensitive-enabled-alert',
  scope: 'organisation',
  payload: z.object({
    recipientId: z.uuid(),
    webhookId: z.uuid(),
    actorAdminId: z.uuid(),
    actorKind: z.enum(['admin', 'operator']),
    enabledFull: z.boolean(),
    enabledDownloadUrls: z.boolean(),
    occurredAt: z.iso.datetime(),
  }),
});

// Alerts one Owner when a Webhook is automatically paused after sustained delivery failures.
export const sendWebhookAutoPausedAlertJob = defineJob({
  name: 'organisations.webhook-auto-paused-alert',
  scope: 'organisation',
  payload: z.object({
    recipientId: z.uuid(),
    webhookId: z.uuid(),
    consecutiveFailures: z.number().int().nonnegative(),
    pausedAt: z.iso.datetime(),
  }),
});

// Delivers one Webhook event asynchronously. Runs in ManualUnitOfWorkJobHandler so DB transactions are
// strictly closed during the outbound HTTP call; Redis carries IDs only (never PII or secrets).
export const deliverWebhookJob = defineJob({
  name: 'organisations.webhook-deliver',
  scope: 'organisation',
  manualUnitOfWork: true,
  attempts: MAX_WEBHOOK_DELIVERY_ATTEMPTS,
  backoffType: WEBHOOK_BACKOFF_TYPE,
  payload: z.object({
    deliveryId: z.uuid(),
    initiatedByAdminId: z.uuid().optional(),
    initiatedByKind: z.enum(['admin', 'operator']).optional(),
  }),
});
