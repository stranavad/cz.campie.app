export interface OriginValidationOptions {
  readonly allowLocalhostHttp: boolean;
}

const ORIGIN_PATTERN = /^(https?):\/\/([^/:?#\s@]+)(?::([1-9]\d{0,4}))?$/i;
const HOST_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MAX_HOSTNAME_LENGTH = 253;
const MAX_PORT = 65535;

/**
 * Validate and normalize a pure return origin (`scheme://host[:port]`, no path, query, fragment,
 * credentials, wildcards or trailing slash). Production allows `https:` only; non-production also
 * permits `http://localhost` (with optional port).
 * @param input raw origin string
 * @param options environment rules
 */
export function normalizeReturnOrigin(input: string, options: OriginValidationOptions): string | null {
  const trimmed = input.trim();
  const match = ORIGIN_PATTERN.exec(trimmed);

  if (match === null) {
    return null;
  }

  const scheme = match[1]?.toLowerCase();
  const hostname = match[2]?.toLowerCase();
  const portText = match[3];

  if (scheme === undefined || hostname === undefined || hostname.length > MAX_HOSTNAME_LENGTH) {
    return null;
  }

  const labels = hostname.split('.');

  if (labels.some((label) => !HOST_LABEL_PATTERN.test(label))) {
    return null;
  }

  if (scheme === 'http' && !(options.allowLocalhostHttp && hostname === 'localhost')) {
    return null;
  }

  if (portText !== undefined) {
    const port = Number(portText);

    if (!Number.isInteger(port) || port < 1 || port > MAX_PORT) {
      return null;
    }

    const isDefaultPort = (scheme === 'https' && port === 443) || (scheme === 'http' && port === 80);

    return isDefaultPort ? `${scheme}://${hostname}` : `${scheme}://${hostname}:${port}`;
  }

  return `${scheme}://${hostname}`;
}

/**
 * Validate and deduplicate a list of return origins. Returns the canonical origins or the first
 * offending input string.
 * @param origins raw origin list
 * @param options environment rules
 */
export function normalizeReturnOrigins(
  origins: readonly string[],
  options: OriginValidationOptions,
): { readonly ok: true; readonly origins: string[] } | { readonly ok: false; readonly invalid: string } {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const raw of origins) {
    const origin = normalizeReturnOrigin(raw, options);

    if (origin === null) {
      return { ok: false, invalid: raw };
    }

    if (!seen.has(origin)) {
      seen.add(origin);
      normalized.push(origin);
    }
  }

  return { ok: true, origins: normalized };
}
