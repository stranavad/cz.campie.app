// Operational domain events an Organisation Webhook may subscribe to.
export const WEBHOOK_OPERATIONAL_EVENT_TYPES = [
  'registration.created',
  'registration.moved',
  'participant.cancelled',
  'registration.erased',
  'payment.recorded',
  'invoice_request.created',
  'invoice_request.updated',
  'invoice_request.invoiced',
  'consent.signed',
  'consent.withdrawn',
  'document.uploaded',
  'document.reviewed',
  'health_record.completed',
  'health_record.reopened',
  'camp_letter.submitted',
] as const;

export type WebhookOperationalEventType = (typeof WEBHOOK_OPERATIONAL_EVENT_TYPES)[number];

// Interactive test ping event; never subscribable on a Webhook's events list.
export const WEBHOOK_TEST_EVENT_TYPE = 'webhook.test' as const;

// Complete set of v1 Webhook event types (15 operational + test ping).
export const WEBHOOK_EVENT_TYPES = [...WEBHOOK_OPERATIONAL_EVENT_TYPES, WEBHOOK_TEST_EVENT_TYPE] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export const WEBHOOK_PAYLOAD_LEVELS = ['minimal', 'standard', 'full'] as const;

export type WebhookPayloadLevel = (typeof WEBHOOK_PAYLOAD_LEVELS)[number];

export const WEBHOOK_DELIVERY_STATUSES = ['pending', 'retrying', 'delivered', 'failed', 'cancelled'] as const;

export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

export const WEBHOOK_DELIVERY_ERROR_CODES = [
  'http_error',
  'redirect_blocked',
  'ssrf_blocked',
  'dns_failed',
  'tls_error',
  'timeout',
  'network_error',
] as const;

export type WebhookDeliveryErrorCode = (typeof WEBHOOK_DELIVERY_ERROR_CODES)[number];

export const WEBHOOK_ACTOR_KINDS = ['guardian', 'api', 'gateway', 'admin', 'system'] as const;

export type WebhookActorKind = (typeof WEBHOOK_ACTOR_KINDS)[number];

export const WEBHOOK_ACTOR_SOURCES = ['public', 'api', 'admin'] as const;

export type WebhookActorSource = (typeof WEBHOOK_ACTOR_SOURCES)[number];

export const WEBHOOK_API_VERSION = 'v1' as const;
export const WEBHOOK_SECRET_PREFIX = 'whsec_';
export const WEBHOOK_SECRET_DISPLAY_PREFIX_LENGTH = 12;
export const MAX_WEBHOOKS_PER_ORGANISATION = 10;
export const MAX_WEBHOOK_CUSTOM_HEADERS = 3;
export const WEBHOOK_MAX_URL_LENGTH = 2048;
export const WEBHOOK_MAX_CUSTOM_HEADER_NAME_LENGTH = 100;
export const WEBHOOK_MAX_CUSTOM_HEADER_VALUE_LENGTH = 1000;
export const WEBHOOK_SECRET_ROTATION_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WEBHOOK_DELIVERY_RETENTION_DAYS = 14;
export const WEBHOOK_MAX_RESPONSE_SNIPPET_LENGTH = 1024;
