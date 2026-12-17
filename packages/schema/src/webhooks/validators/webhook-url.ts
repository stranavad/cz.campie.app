import { WEBHOOK_MAX_URL_LENGTH } from '../events/webhook-constants.schema.ts';

export const WEBHOOK_URL_ERROR_CODES = [
  'webhook_url_empty',
  'webhook_url_too_long',
  'webhook_url_invalid',
  'webhook_url_https_required',
  'webhook_url_credentials_forbidden',
  'webhook_url_port_forbidden',
  'webhook_url_host_forbidden',
] as const;

export type WebhookUrlErrorCode = (typeof WEBHOOK_URL_ERROR_CODES)[number];

export type WebhookUrlValidationResult =
  | { readonly ok: true; readonly url: string; readonly host: string }
  | { readonly ok: false; readonly code: WebhookUrlErrorCode };

// RFC 1035 / 1123 DNS label (ASCII hostnames and punycode xn-- labels).
const DNS_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const NUMERIC_OR_HEX_LABEL_PATTERN = /^(?:\d+|0x[0-9a-f]+)$/;
// Reject ASCII control chars, whitespace, backslashes, and unsafe RFC 3986 URI characters that diverge across URL parsers.
const FORBIDDEN_URL_CHAR_PATTERN = /[\p{Cc}\s\\<>"`{}|^]/u;
const SCHEME_PREFIX_PATTERN = /^([a-z][a-z0-9+.-]*):\/\//i;
const AUTHORITY_SPLIT_PATTERN = /^([^/?#]*)(.*)$/;

const FORBIDDEN_EXACT_HOSTS = new Set(['localhost', 'local', 'internal', 'localdomain', 'arpa']);
const FORBIDDEN_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.arpa'];

function isPublicDnsHostname(hostname: string): boolean {
  if (hostname === '' || hostname.length > 253) {
    return false;
  }

  // Reject IPv6 brackets, stray colons, or trailing-dot FQDNs.
  if (hostname.startsWith('[') || hostname.includes(':') || hostname.endsWith('.')) {
    return false;
  }

  if (FORBIDDEN_EXACT_HOSTS.has(hostname) || FORBIDDEN_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return false;
  }

  const labels = hostname.split('.');

  // Require at least two labels (e.g. hooks.example.cz); single-label internal names or numeric IPs are forbidden.
  if (labels.length < 2) {
    return false;
  }

  // Reject raw IPv4 literals in dotted-decimal, octal, or hex notation.
  if (labels.every((label) => NUMERIC_OR_HEX_LABEL_PATTERN.test(label))) {
    return false;
  }

  const tld = labels[labels.length - 1];

  if (tld === undefined || NUMERIC_OR_HEX_LABEL_PATTERN.test(tld) || tld.length < 2) {
    return false;
  }

  return labels.every((label) => DNS_LABEL_PATTERN.test(label));
}

/**
 * Strictly validate an outbound Webhook target URL.
 * Requires https:// on port 443 (implicit or explicit), a public DNS hostname (never localhost, .local,
 * .internal, or raw IPv4/IPv6 literals), no embedded credentials, and max length 2048.
 * @param raw candidate URL string
 */
export function validateWebhookUrl(raw: string): WebhookUrlValidationResult {
  const trimmed = raw.trim();

  if (trimmed === '') {
    return { ok: false, code: 'webhook_url_empty' };
  }

  if (trimmed.length > WEBHOOK_MAX_URL_LENGTH) {
    return { ok: false, code: 'webhook_url_too_long' };
  }

  if (FORBIDDEN_URL_CHAR_PATTERN.test(trimmed)) {
    return { ok: false, code: 'webhook_url_invalid' };
  }

  const schemeMatch = SCHEME_PREFIX_PATTERN.exec(trimmed);

  if (schemeMatch === null) {
    return { ok: false, code: 'webhook_url_invalid' };
  }

  const scheme = schemeMatch[1]?.toLowerCase();

  if (scheme !== 'https') {
    return { ok: false, code: 'webhook_url_https_required' };
  }

  const afterScheme = trimmed.slice(schemeMatch[0].length);
  const authorityMatch = AUTHORITY_SPLIT_PATTERN.exec(afterScheme);

  if (authorityMatch === null) {
    return { ok: false, code: 'webhook_url_invalid' };
  }

  const authority = authorityMatch[1] ?? '';
  const rest = authorityMatch[2] ?? '';

  if (authority === '') {
    return { ok: false, code: 'webhook_url_invalid' };
  }

  if (authority.includes('@')) {
    return { ok: false, code: 'webhook_url_credentials_forbidden' };
  }

  // Raw IPv6 literals like [::1] or [2001:db8::1] are always forbidden.
  if (authority.startsWith('[') || authority.includes(']')) {
    return { ok: false, code: 'webhook_url_host_forbidden' };
  }

  const colonIndex = authority.indexOf(':');
  let rawHost = authority;

  if (colonIndex !== -1) {
    // Multiple colons indicate an unbracketed IPv6 or malformed authority.
    if (authority.indexOf(':', colonIndex + 1) !== -1) {
      return { ok: false, code: 'webhook_url_host_forbidden' };
    }

    rawHost = authority.slice(0, colonIndex);
    const port = authority.slice(colonIndex + 1);

    if (port !== '443') {
      return { ok: false, code: 'webhook_url_port_forbidden' };
    }
  }

  const hostname = rawHost.toLowerCase();

  if (!isPublicDnsHostname(hostname)) {
    return { ok: false, code: 'webhook_url_host_forbidden' };
  }

  const normalizedRest = rest === '' || rest.startsWith('?') || rest.startsWith('#') ? `/${rest}` : rest;

  return {
    ok: true,
    url: `https://${hostname}${normalizedRest}`,
    host: hostname,
  };
}
