import { z } from 'zod';

import { endpointStatus, errorResponseSchema, type EndpointDefinition } from '@repo/schema/shared';

import {
  externalV1GetCampEndpoint,
  externalV1ListCampsEndpoint,
  externalV1ListTurnusyEndpoint,
} from './camps/camps.contracts.ts';
import {
  externalV1GetCardPaymentResultEndpoint,
  externalV1StartCardPaymentEndpoint,
} from './card-payments/card-payments.contracts.ts';
import { buildOpenApiWebhooksBundle, WEBHOOK_HEADER_PARAMETERS, WEBHOOKS_GUIDE_MARKDOWN } from './openapi-webhooks.ts';
import { externalV1PreviewPriceEndpoint } from './pricing/price-preview.contracts.ts';
import {
  EXTERNAL_V1_DECLARATION_FILE_PATH,
  externalV1DeclarationFileParamsSchema,
  externalV1GetRegistrationFormEndpoint,
} from './registration-form/registration-form.contracts.ts';
import {
  externalV1GetSubmittedPrihlaskyEndpoint,
  externalV1SubmitRegistrationEndpoint,
} from './registrations/registrations.contracts.ts';

type JsonSchema = Record<string, unknown>;

interface OperationMeta {
  readonly operationId: string;
  readonly tag: 'Camps' | 'Registration form' | 'Registration' | 'Card payments';
  readonly summary: string;
  readonly description: string;
  readonly errorStatuses: readonly (readonly [number, string, readonly string[]])[];
}

export type ExternalV1OperationEntry =
  | (OperationMeta & {
      readonly kind: 'json';
      readonly endpoint: EndpointDefinition;
    })
  | (OperationMeta & {
      readonly kind: 'binary';
      readonly method: EndpointDefinition['method'];
      readonly path: string;
      readonly params: z.ZodObject<Record<string, z.ZodType>>;
      readonly contentType: string;
      readonly status: number;
    });

const COMMON_AUTH_ERRORS = [
  [400, 'Invalid request or malformed X-Client-Ip header', ['client_ip_invalid']],
  [401, 'Missing, malformed, unknown or revoked API key', ['api_key_invalid']],
  [403, 'Organisation is pending approval or suspended', ['organisation_not_approved', 'organisation_suspended']],
  [429, 'Rate limit exceeded (per-guardian IP, per-API-key or per-Organisation ceiling)', ['requests_throttled']],
] as const;

// Single source of truth listing every authenticated /v1 operation exposed to external websites.
export const EXTERNAL_V1_OPERATIONS: readonly ExternalV1OperationEntry[] = [
  {
    kind: 'json',
    endpoint: externalV1ListCampsEndpoint,
    operationId: 'listCamps',
    tag: 'Camps',
    summary: 'List Camps of the Organisation',
    description:
      'Returns all Camps owned by the API key Organisation together with payment/invoice capability flags and whether a registration form has been published.',
    errorStatuses: [...COMMON_AUTH_ERRORS],
  },
  {
    kind: 'json',
    endpoint: externalV1GetCampEndpoint,
    operationId: 'getCamp',
    tag: 'Camps',
    summary: 'Get Camp metadata by slug',
    description:
      'Returns public metadata, contact details, accent colour, payment/invoice switches and Sibling discount configuration for one Camp. Supports former-slug fallback.',
    errorStatuses: [...COMMON_AUTH_ERRORS, [404, 'Camp not found', []]],
  },
  {
    kind: 'json',
    endpoint: externalV1ListTurnusyEndpoint,
    operationId: 'listTurnusy',
    tag: 'Camps',
    summary: 'List Turnusy of a Camp',
    description:
      'Returns all Turnusy of the Camp with dates, age limits, prices (base, early bird, current `priceNow`, deposit), registration window, live availability and remaining places. Supports former-slug fallback.',
    errorStatuses: [...COMMON_AUTH_ERRORS, [404, 'Camp not found', []]],
  },
  {
    kind: 'json',
    endpoint: externalV1GetRegistrationFormEndpoint,
    operationId: 'getRegistrationForm',
    tag: 'Registration form',
    summary: 'Get resolved registration form schema',
    description:
      'Returns the Camp latest published registration form as an ordered, self-describing list of core, enabled standard and custom fields with resolved Czech labels, hints, surcharges and merged options (including platform options such as `own` transport alongside Camp boarding places), plus declarations.',
    errorStatuses: [...COMMON_AUTH_ERRORS, [404, 'Camp not found or has no published form', []]],
  },
  {
    kind: 'binary',
    method: 'GET',
    path: EXTERNAL_V1_DECLARATION_FILE_PATH,
    params: externalV1DeclarationFileParamsSchema,
    contentType: 'application/pdf',
    status: 200,
    operationId: 'downloadDeclarationFile',
    tag: 'Registration form',
    summary: 'Stream declaration PDF',
    description:
      'Streams the decrypted PDF attached to a declaration of the Camp latest published form. Intended to be proxied by the external website server so declaration links never expire mid-form.',
    errorStatuses: [...COMMON_AUTH_ERRORS, [404, 'Camp, published form, declaration or attached PDF not found', []]],
  },
  {
    kind: 'json',
    endpoint: externalV1PreviewPriceEndpoint,
    operationId: 'previewPrice',
    tag: 'Registration',
    summary: 'Preview live registration price',
    description:
      'Computes live server-side price lines, total, Deposit availability/amount and Discount code status (`applied`, `expired`, `exhausted`, `inactive`, `unknown`) without reserving places.',
    errorStatuses: [...COMMON_AUTH_ERRORS, [404, 'Camp, published form or Turnus not found', []]],
  },
  {
    kind: 'json',
    endpoint: externalV1SubmitRegistrationEndpoint,
    operationId: 'submitRegistration',
    tag: 'Registration',
    summary: 'Submit a Registration',
    description:
      'Validates answers against the latest published form, reserves places atomically, creates the Registration with `source: "api"`, audits it under the Guardian actor with API key metadata, and queues confirmation email, Přihláška PDF and team notification jobs. Safe to retry with the same `idempotencyKey`.',
    errorStatuses: [
      [
        400,
        'Validation failure or invalid submission answers (`fields` lists machine-readable field error codes)',
        ['submission_invalid', 'client_ip_invalid'],
      ],
      [401, 'Missing, malformed, unknown or revoked API key', ['api_key_invalid']],
      [403, 'Organisation is pending approval or suspended', ['organisation_not_approved', 'organisation_suspended']],
      [404, 'Camp, published form or Turnus not found', []],
      [
        409,
        'Turnus unavailable or idempotency key reused for a different Turnus',
        [
          'turnus_not_yet_open',
          'turnus_window_closed',
          'turnus_closed_manually',
          'turnus_full',
          'idempotency_key_reused',
        ],
      ],
      [429, 'Rate limit exceeded', ['requests_throttled']],
      [503, 'Turnus placement lock timed out - retry with the same idempotencyKey', ['turnus_busy']],
    ],
  },
  {
    kind: 'json',
    endpoint: externalV1GetSubmittedPrihlaskyEndpoint,
    operationId: 'getSubmittedPrihlasky',
    tag: 'Registration',
    summary: 'Fetch submitted Přihlášky download links',
    description:
      'Looks up generated Přihláška PDFs for a Registration submitted with `idempotencyKey` within the last 24 hours, returning absolute short-lived download URLs on `api.<PLATFORM_DOMAIN>/downloads/{token}`.',
    errorStatuses: [
      ...COMMON_AUTH_ERRORS,
      [404, 'No active Registration submitted with this idempotencyKey in the last 24 hours', []],
    ],
  },
  {
    kind: 'json',
    endpoint: externalV1StartCardPaymentEndpoint,
    operationId: 'startCardPayment',
    tag: 'Card payments',
    summary: 'Start Comgate card payment for a submitted Registration',
    description:
      'Starts a Comgate card payment for the amount due now of a Registration submitted within the last 24 hours. Kept separate from submission so a Comgate outage never blocks securing a place. Optional `returnUrl` must match an origin listed in the API key `allowedReturnOrigins`.',
    errorStatuses: [
      [
        400,
        'Invalid body, malformed X-Client-Ip or returnUrl origin not allowlisted',
        ['return_url_not_allowed', 'client_ip_invalid'],
      ],
      [401, 'Missing, malformed, unknown or revoked API key', ['api_key_invalid']],
      [403, 'Organisation is pending approval or suspended', ['organisation_not_approved', 'organisation_suspended']],
      [404, 'No active Registration submitted with this idempotencyKey in the last 24 hours', []],
      [
        409,
        'Organisation has no Comgate account configured or nothing is due now',
        ['card_payment_unavailable', 'card_payment_nothing_due'],
      ],
      [429, 'Rate limit exceeded', ['requests_throttled']],
      [
        503,
        'Comgate gateway call failed; the Registration remains intact and payable by transfer',
        ['card_payment_unavailable'],
      ],
    ],
  },
  {
    kind: 'json',
    endpoint: externalV1GetCardPaymentResultEndpoint,
    operationId: 'getCardPaymentResult',
    tag: 'Card payments',
    summary: 'Get card payment result',
    description:
      'Returns the status (`paid`, `pending`, `failed`), amount, Registration reference, Participant first names and fallback bank/QR payment instructions (null once paid) for a Comgate transaction. Queries Comgate when still pending and records paid transactions.',
    errorStatuses: [...COMMON_AUTH_ERRORS, [404, 'Card payment transaction not found', []]],
  },
];

const API_DESCRIPTION = [
  'Server-to-server external registration API for camp websites owned by Organisations on Campie.',
  '',
  '### Authentication & Security',
  '- Authenticate every request with `Authorization: Bearer cmp_<token>` using an Organisation-scoped **API key** created by an Owner in Campie Organisation settings.',
  '- Call `/v1` strictly **server-to-server** from your website backend. Never embed an API key in browser JavaScript; `/v1` intentionally serves no CORS headers.',
  '- Optionally forward the Guardian end-user IP via `X-Client-Ip` (a single valid IPv4 or IPv6 address) for declaration IP proof, Audit entries and per-guardian rate limiting. Per-API-key and per-Organisation ceilings always apply.',
  '',
  '### Idempotency & Payment Resilience',
  '- Generate a fresh UUID `idempotencyKey` per registration attempt and send it to `POST /v1/camps/{campSlug}/registrations`. Retrying with the same key safely returns the original Registration without double-booking.',
  '- Card-payment kickoff (`POST /v1/card-payments`) is intentionally separate from submission so a payment gateway outage never blocks reserving a place.',
  '- Configure `allowedReturnOrigins` on your API key in Campie settings to send Guardians back to your own website after Comgate payment.',
  '',
  '### Bot Protection & Guardian Portal',
  '- Verify bot challenges (such as Cloudflare Turnstile) on your own website backend before calling `/v1`.',
  '- After submission, Guardians manage Consents, Documents, Health records and Camp letters in the Campie Guardian portal (`https://{subdomain}.campie.cz/portal`).',
  '',
  '### Versioning Policy',
  '- `/v1` is strictly **additive-only** (new endpoints, optional request fields with backwards-compatible defaults, additive response properties and new dynamic form fields). Any breaking change is released under `/v2`.',
  '',
  WEBHOOKS_GUIDE_MARKDOWN,
].join('\n');

/**
 * Convert an Express-style path (`/v1/camps/:campSlug`) into an OpenAPI path template (`/v1/camps/{campSlug}`).
 * @param path Express route path
 */
export function expressPathToOpenApi(path: string): string {
  return path.replaceAll(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function toCleanJsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const generated = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io,
    unrepresentable: 'any',
  }) as JsonSchema;

  const { $schema: _ignored, ...rest } = generated;

  return rest;
}

function pathParametersOf(paramsSchema: z.ZodType | undefined): Record<string, unknown>[] {
  if (paramsSchema === undefined) {
    return [];
  }

  const jsonSchema = toCleanJsonSchema(paramsSchema, 'input');
  const properties = (jsonSchema.properties ?? {}) as Record<string, JsonSchema>;

  return Object.entries(properties).map(([name, schema]) => ({
    name,
    in: 'path',
    required: true,
    schema,
  }));
}

function errorResponsesOf(
  errorStatuses: readonly (readonly [number, string, readonly string[]])[],
): Record<string, unknown> {
  const responses: Record<string, unknown> = {};

  for (const [status, description, codes] of errorStatuses) {
    const suffix = codes.length > 0 ? ` (codes: ${codes.map((c) => `\`${c}\``).join(', ')})` : '';

    responses[String(status)] = {
      description: `${description}${suffix}`,
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    };
  }

  return responses;
}

export interface OpenApi31Document {
  readonly openapi: '3.1.0';
  readonly info: {
    readonly title: string;
    readonly version: string;
    readonly description: string;
  };
  readonly servers: readonly { readonly url: string; readonly description: string }[];
  readonly security: readonly { readonly bearerAuth: readonly string[] }[];
  readonly tags: readonly { readonly name: string; readonly description: string }[];
  readonly paths: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly webhooks: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly components: {
    readonly securitySchemes: Record<string, unknown>;
    readonly parameters: Record<string, unknown>;
    readonly schemas: Record<string, unknown>;
  };
}

/**
 * Generate the deterministic OpenAPI 3.1.0 specification directly from the `/v1` Zod endpoint contracts.
 */
export function buildExternalV1OpenApiDocument(): OpenApi31Document {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const entry of EXTERNAL_V1_OPERATIONS) {
    const rawPath = entry.kind === 'json' ? entry.endpoint.path : entry.path;
    const method = (entry.kind === 'json' ? entry.endpoint.method : entry.method).toLowerCase();
    const openApiPath = expressPathToOpenApi(rawPath);

    const pathParams = pathParametersOf(entry.kind === 'json' ? entry.endpoint.params : entry.params);
    const parameters: Record<string, unknown>[] = [...pathParams, { $ref: '#/components/parameters/ClientIpHeader' }];

    const responses: Record<string, unknown> = {};

    if (entry.kind === 'json') {
      const status = endpointStatus(entry.endpoint);

      responses[String(status)] =
        entry.endpoint.response === undefined
          ? { description: 'Success (no content)' }
          : {
              description: 'Success',
              content: {
                'application/json': {
                  schema: toCleanJsonSchema(entry.endpoint.response, 'output'),
                },
              },
            };
    } else {
      responses[String(entry.status)] = {
        description: 'Decrypted PDF stream',
        content: {
          [entry.contentType]: {
            schema: { type: 'string', format: 'binary' },
          },
        },
      };
    }

    Object.assign(responses, errorResponsesOf(entry.errorStatuses));

    const operation: Record<string, unknown> = {
      operationId: entry.operationId,
      tags: [entry.tag],
      summary: entry.summary,
      description: entry.description,
      parameters,
      ...(entry.kind === 'json' && entry.endpoint.body !== undefined
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: toCleanJsonSchema(entry.endpoint.body, 'input'),
                },
              },
            },
          }
        : {}),
      responses,
    };

    paths[openApiPath] ??= {};
    paths[openApiPath][method] = operation;
  }

  const webhooksBundle = buildOpenApiWebhooksBundle((schema) => toCleanJsonSchema(schema, 'output'));

  return {
    openapi: '3.1.0',
    info: {
      title: 'Campie External Registration API & Outbound Webhooks',
      version: '1.0.0',
      description: API_DESCRIPTION,
    },
    servers: [
      { url: 'https://api.campie.cz', description: 'Production' },
      { url: 'http://api.localhost', description: 'Local development (Docker Compose)' },
    ],
    security: [{ bearerAuth: [] }],
    tags: [
      { name: 'Camps', description: 'Read Organisation Camps and their Turnusy.' },
      {
        name: 'Registration form',
        description: 'Fetch the resolved registration form schema and stream declaration PDFs.',
      },
      {
        name: 'Registration',
        description: 'Preview live prices, submit Registrations with idempotency and fetch Přihlášky.',
      },
      {
        name: 'Card payments',
        description: 'Start Comgate card payments returning to allowlisted origins and inspect payment results.',
      },
      {
        name: 'Webhooks',
        description:
          'Outbound Standard Webhooks v1 event deliveries pushed asynchronously by Campie to Organisation-configured HTTPS endpoints.',
      },
    ],
    paths,
    webhooks: webhooksBundle.webhooks,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'cmp_<token>',
          description: 'Organisation-scoped API key managed by Organisation Owners in Campie settings.',
        },
      },
      parameters: {
        ClientIpHeader: {
          name: 'X-Client-Ip',
          in: 'header',
          required: false,
          description:
            'Optional single valid IPv4 or IPv6 address of the end-user Guardian forwarded by your server for declaration proof, Audit entries and per-guardian rate limits.',
          schema: { type: 'string' },
        },
        ...WEBHOOK_HEADER_PARAMETERS,
      },
      schemas: {
        ErrorResponse: toCleanJsonSchema(errorResponseSchema, 'output'),
        ...webhooksBundle.schemas,
      },
    },
  };
}
