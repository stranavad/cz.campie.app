import type { z } from 'zod';

import {
  buildWebhookSamplePayload,
  getWebhookEnvelopeSchema,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_PAYLOAD_LEVELS,
  type WebhookEventType,
  type WebhookPayloadLevel,
} from '@repo/schema/webhooks';

type JsonSchema = Record<string, unknown>;

interface WebhookEventDoc {
  readonly summary: string;
  readonly description: string;
}

const WEBHOOK_EVENT_DOCS: Readonly<Record<WebhookEventType, WebhookEventDoc>> = {
  'registration.created': {
    summary: 'Registration created',
    description:
      'Fired whenever a new Registration is submitted through the public hosted form (`actor.kind = "guardian"`, `actor.source = "public"`), the external `/v1` API (`actor.kind = "api"`, `actor.source = "api"`), or manual admin creation (`actor.kind = "admin"`, `actor.source = "admin"`). On `standard` and `full`, `data.participants[].prihlaskaFile` is populated when the generated Přihláška PDF already exists and carries a 15-minute `downloadUrl` if `includeDownloadUrls` is enabled.',
  },
  'registration.moved': {
    summary: 'Registration moved to another Turnus',
    description:
      'Fired when an admin moves a Registration from one Turnus to another within the same Camp (`actor.kind = "admin"`). Includes previous and target Turnus identifiers and names.',
  },
  'participant.cancelled': {
    summary: 'Participant Cancelled',
    description:
      'Fired when an admin cancels a Participant (emitted once per Cancelled Participant, including during Cancel all). Includes the count of remaining active Participants on the Registration.',
  },
  'registration.erased': {
    summary: 'Registration Erased (tombstone only)',
    description:
      'Fired when an Organisation Owner permanently erases a Registration. Any pending or retrying deliveries for the erased Registration are cancelled first. Always carries tombstone IDs only (`registrationId`, `campId`, `turnusId`, `erasedAt`, `adminUrl`) with zero personal data across all payload levels.',
  },
  'payment.recorded': {
    summary: 'Payment recorded on the ledger',
    description:
      'Fired when a payment or Correcting payment is recorded for a Registration: manual bank transfers (`actor.kind = "admin"`, `data.source = "manual"`), admin Correcting payments (`data.isCorrecting = true`), and Comgate card payments (`actor.kind = "gateway"`, `data.source = "comgate"`). Amounts are whole CZK integers.',
  },
  'invoice_request.created': {
    summary: 'Invoice request created',
    description:
      'Fired when an Invoice request (e.g. FKSP / employer contribution) is submitted during Registration or added later in the Guardian portal or admin interface.',
  },
  'invoice_request.updated': {
    summary: 'Invoice request updated',
    description: 'Fired when an existing Invoice request is edited by a Guardian in the portal or by an admin.',
  },
  'invoice_request.invoiced': {
    summary: 'Invoice request marked as Invoiced',
    description:
      'Fired when an admin marks an Invoice request as Invoiced ("Vyfakturováno") or uploads the first invoice PDF causing the state to transition to `invoiced`. On `standard` and `full`, `invoiceFiles` includes 15-minute `downloadUrl` links when `includeDownloadUrls` is enabled.',
  },
  'consent.signed': {
    summary: 'Consent signed by Guardian',
    description:
      'Fired when a Guardian signs a Consent version in the portal (`actor.kind = "guardian"`). Includes `declinedItemCount` on all levels, full `declinedItems[]` on `standard`/`full`, and optional `signedPdf` (with 15-minute `downloadUrl` when ready and `includeDownloadUrls` is enabled).',
  },
  'consent.withdrawn': {
    summary: 'Consent Withdrawn by Guardian',
    description:
      'Fired when a Guardian withdraws a previously signed Consent in the portal (`actor.kind = "guardian"`).',
  },
  'document.uploaded': {
    summary: 'Document uploaded',
    description:
      'Fired when a Guardian uploads or replaces a Document in the portal (`actor.kind = "guardian"`) or an admin uploads one on the Guardian\'s behalf (`actor.kind = "admin"`). When `isHealth` is `true`, `downloadUrl` is strictly omitted on `standard` and minted only on `full` with `includeDownloadUrls: true`.',
  },
  'document.reviewed': {
    summary: 'Document reviewed (Approved or Returned)',
    description:
      'Fired when an admin approves or returns an uploaded Document (`actor.kind = "admin"`). When `isHealth` is `true`, `downloadUrl` is omitted on `standard` and included only on `full` with `includeDownloadUrls: true`.',
  },
  'health_record.completed': {
    summary: 'Health record completed',
    description:
      'Fired when a Participant Health record transitions to `filled` (digital completion by a Guardian or admin, or paper handover recorded by an admin). Decrypted clinical `answers`, `medications`, and medical attachment `downloadUrl` links are strictly present only on `full`.',
  },
  'health_record.reopened': {
    summary: 'Health record reopened',
    description:
      'Fired when an admin reopens a filled Health record back to `in_progress` (`actor.kind = "admin"`). Decrypted clinical `answers` and `medications` are included only on `full`.',
  },
  'camp_letter.submitted': {
    summary: 'Camp letter (Táborová pošta) submitted',
    description:
      'Fired when a Guardian, invited access-email writer, or share-link relative submits a Camp letter (`actor.kind = "guardian"`). Decrypted `recipientTitle`, `body`, `senderDisplayName`, and back-side `photo.downloadUrl` are strictly present only on `full`.',
  },
  'webhook.test': {
    summary: 'Interactive test ping',
    description:
      'Sent synchronously when an Owner or authorized Platform operator clicks "Otestovat" on a Webhook in Campie settings. Never emitted automatically by domain actions and never subscribable in a Webhook `events` array.',
  },
};

export const WEBHOOK_HEADER_PARAMETERS: Record<string, Record<string, unknown>> = {
  WebhookIdHeader: {
    name: 'webhook-id',
    in: 'header',
    required: true,
    description:
      'Unique UUIDv7 event identifier matching `eventId` in the JSON body (Standard Webhooks). Remains identical across retries - use it for idempotent deduplication.',
    schema: { type: 'string', format: 'uuid' },
  },
  WebhookTimestampHeader: {
    name: 'webhook-timestamp',
    in: 'header',
    required: true,
    description:
      'Unix timestamp in whole seconds (UTC) when Campie signed this delivery attempt. Reject requests outside a +/- 5 minute tolerance window to block replay attacks.',
    schema: { type: 'string', pattern: '^[0-9]+$' },
  },
  WebhookSignatureHeader: {
    name: 'webhook-signature',
    in: 'header',
    required: true,
    description:
      'Standard Webhooks HMAC-SHA256 signature (`v1,<base64>`) computed over `${webhook-id}.${webhook-timestamp}.${rawBody}` using the base64-decoded secret after `whsec_`. During a 24-hour key rotation window, carries two space-separated signatures (`v1,<current> v1,<previous>`).',
    schema: { type: 'string' },
  },
  WebhookEventHeader: {
    name: 'X-Campie-Event',
    in: 'header',
    required: true,
    description: 'Event type identifier matching `eventType` in the JSON envelope (convenience routing header).',
    schema: { type: 'string', enum: [...WEBHOOK_EVENT_TYPES] },
  },
  WebhookUserAgentHeader: {
    name: 'User-Agent',
    in: 'header',
    required: true,
    description: 'Fixed Campie webhook delivery agent identifier (`Campie-Webhooks/1.0`).',
    schema: { type: 'string', const: 'Campie-Webhooks/1.0' },
  },
};

const WEBHOOK_HEADER_REFS = Object.keys(WEBHOOK_HEADER_PARAMETERS).map((name) => ({
  $ref: `#/components/parameters/${name}`,
}));

const WEBHOOK_RECEIVER_RESPONSES: Record<string, Record<string, unknown>> = {
  '2XX': {
    description:
      'Webhook accepted within the 10-second total timeout (including DNS). Any HTTP 2xx status marks the delivery as succeeded; at most 4 KiB of the response body is read and the first 1 KiB (sanitized) is stored for debugging.',
  },
  '3XX': {
    description:
      'Redirects are never followed (SSRF protection) and are recorded immediately as a permanent delivery failure (`redirect_blocked`) without retries.',
  },
  '4XX': {
    description:
      'Receiver returned a 4xx client error. Retried with exponential backoff (`30s, 2m, 10m, 30m, 1h, 3h, 6h, 12h`, up to 8 retries over ~23 hours); 20 consecutive failures (or 72 hours with zero successes) automatically pause the Webhook.',
  },
  '5XX': {
    description:
      'Receiver returned a 5xx server error or exceeded the 10-second timeout. Retried with exponential backoff (`30s, 2m, 10m, 30m, 1h, 3h, 6h, 12h`, up to 8 retries over ~23 hours); 20 consecutive failures (or 72 hours with zero successes) automatically pause the Webhook.',
  },
};

export const WEBHOOKS_GUIDE_MARKDOWN = [
  '### Outbound Webhooks (Standard Webhooks v1)',
  '- Organisation Owners (or a Platform operator under an explicit `allowWebhooks` support grant) configure HTTPS-only (port 443) outbound **Webhooks** in Campie settings.',
  '- Each Webhook chooses a `payloadLevel`:',
  '  - `minimal`: IDs, Camp/Turnus names, dates, counts, money totals, statuses and admin deep-links (zero PII, zero download URLs).',
  '  - `standard`: operational summary (Variable symbol, Participant/Guardian names & contacts, pricing, Consents, Documents, non-sensitive answers). Never includes `rodné číslo`, health notes, Health record clinical answers/medications, Camp letter body/photo, or health-flagged file links.',
  '  - `full` (opt-in with explicit GDPR acknowledgement & Owner alert email): adds decrypted sensitive fields and allows 15-minute signed download URLs for health-flagged files and Camp letter photos when `includeDownloadUrls` is enabled.',
  '- Optional **custom headers** (up to 3 write-only encrypted headers such as `Authorization` or `X-Api-Key`) are supported for no-code receivers like **n8n Header Auth**.',
  '',
  '#### Verifying `webhook-signature` (Node.js / TypeScript)',
  'Every request is signed following the **Standard Webhooks** specification (`${webhook-id}.${webhook-timestamp}.${rawBody}`). Always verify against the exact **raw UTF-8 request body** using a constant-time comparison, check the 5-minute timestamp window, and accept any matching `v1,<sig>` entry so 24-hour dual-secret rotation works with zero downtime:',
  '',
  '```ts',
  "import { createHmac, timingSafeEqual } from 'node:crypto';",
  '',
  'export function verifyCampieWebhook(',
  '  rawBody: string,',
  "  // Map from req.headers['webhook-id'], req.headers['webhook-timestamp'], req.headers['webhook-signature']",
  '  headers: { id: string; timestamp: string; signature: string },',
  '  secret: string, // "whsec_..." copied once from Campie settings',
  '): boolean {',
  '  const nowSec = Math.floor(Date.now() / 1000);',
  '  const tsSec = Number(headers.timestamp);',
  '  if (!Number.isInteger(tsSec) || Math.abs(nowSec - tsSec) > 300) return false;',
  '',
  "  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');",
  '  if (key.length === 0) return false;',
  "  const expected = createHmac('sha256', key)",
  '    .update(`${headers.id}.${headers.timestamp}.${rawBody}`)',
  '    .digest();',
  '',
  "  return headers.signature.split(' ').some((entry) => {",
  "    if (!entry.startsWith('v1,')) return false;",
  "    const candidate = Buffer.from(entry.slice(3), 'base64');",
  '    return candidate.length === expected.length && timingSafeEqual(candidate, expected);',
  '  });',
  '}',
  '```',
  '',
  '#### Delivery Guarantees, Retries & v1 Compatibility',
  '- **At-least-once delivery**: deduplicate on `webhook-id` / `eventId` in your receiver.',
  '- **Timeouts, redirects & response caps**: respond with any `2xx` status within **10 seconds** (including DNS); `3xx` redirects are never followed and fail immediately (`redirect_blocked`); at most 4 KiB of the response body is read and up to 1 KiB (sanitized) is stored for debugging.',
  '- **Retries & auto-pause**: retryable failures retry 8 times over ~23 hours (`30s, 2m, 10m, 30m, 1h, 3h, 6h, 12h`, 9 attempts total). After 20 consecutive failures (or 72 hours with zero successes) Campie automatically pauses the Webhook and emails all Organisation Owners.',
  '- **Additive-only v1 contract**: new event types and optional payload properties may be added in `v1`; existing field names, types and semantics are never broken without releasing `v2`.',
].join('\n');

function pascalCase(value: string): string {
  return value
    .split(/[._-]/)
    .map((part) => (part[0]?.toUpperCase() ?? '') + part.slice(1))
    .join('');
}

function webhookEventSuffix(eventType: WebhookEventType): string {
  return eventType === 'webhook.test' ? 'Test' : pascalCase(eventType);
}

function webhookSchemaComponentName(eventType: WebhookEventType, level: WebhookPayloadLevel): string {
  return `Webhook${webhookEventSuffix(eventType)}${pascalCase(level)}`;
}

function buildWebhookExamples(eventType: WebhookEventType): Record<string, Record<string, unknown>> {
  const minimal = buildWebhookSamplePayload(eventType, 'minimal', false);
  const standard = buildWebhookSamplePayload(eventType, 'standard', false);
  const standardWithUrls = buildWebhookSamplePayload(eventType, 'standard', true);
  const full = buildWebhookSamplePayload(eventType, 'full', false);
  const fullWithUrls = buildWebhookSamplePayload(eventType, 'full', true);

  const examples: Record<string, Record<string, unknown>> = {
    minimal: {
      summary: 'minimal payload (IDs & metadata only, zero PII)',
      value: minimal,
    },
    standard: {
      summary: 'standard payload (operational summary, no sensitive health data)',
      value: standard,
    },
  };

  if (JSON.stringify(standardWithUrls) !== JSON.stringify(standard)) {
    examples.standardWithDownloadUrls = {
      summary: 'standard payload with 15-minute non-health downloadUrl links',
      value: standardWithUrls,
    };
  }

  examples.full = {
    summary: 'full payload (opt-in, includes decrypted sensitive fields)',
    value: full,
  };

  if (JSON.stringify(fullWithUrls) !== JSON.stringify(full)) {
    examples.fullWithDownloadUrls = {
      summary: 'full payload with 15-minute downloadUrl links (including health/letter files)',
      value: fullWithUrls,
    };
  }

  return examples;
}

export interface OpenApiWebhooksBundle {
  readonly webhooks: Record<string, Record<string, unknown>>;
  readonly schemas: Record<string, JsonSchema>;
}

/**
 * Generate the native OpenAPI 3.1 top-level `webhooks` map and named payload component schemas
 * directly from `@repo/schema/webhooks`.
 * @param toSchema converter turning a Zod schema into a Draft 2020-12 JSON Schema object
 */
export function buildOpenApiWebhooksBundle(toSchema: (schema: z.ZodType) => JsonSchema): OpenApiWebhooksBundle {
  const webhooks: Record<string, Record<string, unknown>> = {};
  const schemas: Record<string, JsonSchema> = {};

  for (const eventType of WEBHOOK_EVENT_TYPES) {
    const doc = WEBHOOK_EVENT_DOCS[eventType];
    const mapping: Record<string, string> = {};
    const oneOf: { readonly $ref: string }[] = [];

    for (const level of WEBHOOK_PAYLOAD_LEVELS) {
      const schemaName = webhookSchemaComponentName(eventType, level);
      const ref = `#/components/schemas/${schemaName}`;

      schemas[schemaName] = toSchema(getWebhookEnvelopeSchema(eventType, level));
      mapping[level] = ref;
      oneOf.push({ $ref: ref });
    }

    webhooks[eventType] = {
      post: {
        operationId: `webhook${webhookEventSuffix(eventType)}`,
        tags: ['Webhooks'],
        summary: doc.summary,
        description: doc.description,
        // Outbound webhooks are signed with Standard Webhooks HMAC headers, not authenticated with an API Bearer key.
        security: [],
        parameters: WEBHOOK_HEADER_REFS,
        requestBody: {
          required: true,
          description:
            'JSON webhook envelope matching the Webhook configured `payloadLevel` (`minimal`, `standard`, or `full`). Optional 15-minute `downloadUrl` fields are included only when `includeDownloadUrls` is enabled (and health-flagged files require `full`).',
          content: {
            'application/json': {
              schema: {
                oneOf,
                discriminator: {
                  propertyName: 'payloadLevel',
                  mapping,
                },
              },
              examples: buildWebhookExamples(eventType),
            },
          },
        },
        responses: WEBHOOK_RECEIVER_RESPONSES,
      },
    };
  }

  return { webhooks, schemas };
}
