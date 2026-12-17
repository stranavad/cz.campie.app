import {
  MAX_WEBHOOK_CUSTOM_HEADERS,
  WEBHOOK_MAX_CUSTOM_HEADER_NAME_LENGTH,
  WEBHOOK_MAX_CUSTOM_HEADER_VALUE_LENGTH,
} from '../events/webhook-constants.schema.ts';

export interface WebhookCustomHeader {
  readonly name: string;
  readonly value: string;
}

export const WEBHOOK_HEADER_ERROR_CODES = [
  'webhook_headers_too_many',
  'webhook_header_name_invalid',
  'webhook_header_name_reserved',
  'webhook_header_name_duplicate',
  'webhook_header_value_invalid',
] as const;

export type WebhookHeaderErrorCode = (typeof WEBHOOK_HEADER_ERROR_CODES)[number];

export type WebhookHeadersValidationResult =
  | { readonly ok: true; readonly headers: WebhookCustomHeader[] }
  | { readonly ok: false; readonly code: WebhookHeaderErrorCode; readonly headerName?: string };

// RFC 7230 token characters for HTTP header field names.
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
// Printable ASCII characters only (0x20-0x7E) so Node's HTTP client never rejects values with ERR_INVALID_CHAR
// and CR/LF/control injection is impossible.
const HEADER_VALUE_ALLOWED_PATTERN = /^[ -~]+$/;

const RESERVED_HEADER_NAMES = new Set([
  'host',
  'content-type',
  'content-length',
  'transfer-encoding',
  'connection',
  'accept-encoding',
  'user-agent',
  'cookie',
  'x-edge-secret',
  'x-proxy-secret',
  'proxy-authorization',
  'te',
  'trailer',
  'upgrade',
  'keep-alive',
  'expect',
]);

const RESERVED_HEADER_PREFIXES = ['x-forwarded-', 'webhook-', 'x-campie-'] as const;

/**
 * Tell whether an HTTP header name is reserved by transport, proxy, or Standard Webhooks signing.
 * @param name candidate header name
 */
export function isReservedWebhookHeaderName(name: string): boolean {
  const lower = name.toLowerCase();

  return RESERVED_HEADER_NAMES.has(lower) || RESERVED_HEADER_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Validate up to 3 write-only custom headers for an outbound Webhook.
 * Enforces RFC 7230 header names, reserved-header blocklist, case-insensitive uniqueness,
 * and rejects CR/LF or other control characters in names or values.
 * @param headers candidate custom header list
 */
export function validateWebhookCustomHeaders(headers: readonly WebhookCustomHeader[]): WebhookHeadersValidationResult {
  if (headers.length > MAX_WEBHOOK_CUSTOM_HEADERS) {
    return { ok: false, code: 'webhook_headers_too_many' };
  }

  const seen = new Set<string>();
  const normalized: WebhookCustomHeader[] = [];

  for (const header of headers) {
    if (
      header.name.length === 0 ||
      header.name.length > WEBHOOK_MAX_CUSTOM_HEADER_NAME_LENGTH ||
      !HEADER_NAME_PATTERN.test(header.name)
    ) {
      return { ok: false, code: 'webhook_header_name_invalid', headerName: header.name };
    }

    const name = header.name;

    if (isReservedWebhookHeaderName(name)) {
      return { ok: false, code: 'webhook_header_name_reserved', headerName: name };
    }

    const lower = name.toLowerCase();

    if (seen.has(lower)) {
      return { ok: false, code: 'webhook_header_name_duplicate', headerName: name };
    }

    seen.add(lower);

    if (
      header.value.length === 0 ||
      header.value.length > WEBHOOK_MAX_CUSTOM_HEADER_VALUE_LENGTH ||
      !HEADER_VALUE_ALLOWED_PATTERN.test(header.value)
    ) {
      return { ok: false, code: 'webhook_header_value_invalid', headerName: name };
    }

    const trimmedValue = header.value.trim();

    if (trimmedValue.length === 0) {
      return { ok: false, code: 'webhook_header_value_invalid', headerName: name };
    }

    normalized.push({ name, value: trimmedValue });
  }

  return { ok: true, headers: normalized };
}
