import type { LookupAddress } from 'node:dns';
import { lookup as dnsLookup } from 'node:dns/promises';
import type { ClientRequest, IncomingMessage } from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { performance } from 'node:perf_hooks';

import {
  validateWebhookUrl,
  WEBHOOK_MAX_RESPONSE_SNIPPET_LENGTH,
  type WebhookDeliveryErrorCode,
} from '@repo/schema/webhooks';

import { isPublicIpAddress } from './ssrf-ip.ts';
import { WebhookSender, type WebhookSendRequest, type WebhookSendResult } from './webhook-sender.port.ts';

export const WEBHOOK_HTTP_TIMEOUT_MS = 10_000;
export const WEBHOOK_MAX_RESPONSE_READ_BYTES = 4096;

export type WebhookDnsLookup = (hostname: string) => Promise<readonly LookupAddress[]>;
export type WebhookHttpsRequestFactory = (
  options: https.RequestOptions,
  callback: (res: IncomingMessage) => void,
) => ClientRequest;

export interface HttpWebhookSenderOptions {
  readonly lookupDns?: WebhookDnsLookup;
  readonly requestFactory?: WebhookHttpsRequestFactory;
  readonly timeoutMs?: number;
  readonly nowMs?: () => number;
}

const TLS_ERROR_CODES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'CERT_REVOKED',
  'CERT_UNTRUSTED',
  'CERT_SIGNATURE_FAILURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'ERR_TLS_HANDSHAKE_TIMEOUT',
  'ERR_SSL_WRONG_VERSION_NUMBER',
  'HOSTNAME_MISMATCH',
]);

// Strip ASCII control characters (keeping newline/tab for readability) and normalize whitespace.
const CONTROL_CHAR_PATTERN = /[\p{Cc}]/gu;

function sanitizeResponseSnippet(raw: Buffer): string | null {
  if (raw.length === 0) {
    return null;
  }

  const text = raw
    .toString('utf8')
    .replace(CONTROL_CHAR_PATTERN, (char) => (char === '\n' || char === '\t' ? char : ' '))
    .trim();

  if (text.length === 0) {
    return null;
  }

  return text.slice(0, WEBHOOK_MAX_RESPONSE_SNIPPET_LENGTH);
}

function isTlsError(error: Error): boolean {
  const code = 'code' in error && typeof error.code === 'string' ? error.code : '';

  return (
    TLS_ERROR_CODES.has(code) || code.startsWith('ERR_TLS_') || code.startsWith('ERR_SSL_') || code.startsWith('CERT_')
  );
}

function failureResult(
  errorCode: WebhookDeliveryErrorCode,
  latencyMs: number,
  httpStatus: number | null = null,
  responseSnippet: string | null = null,
): WebhookSendResult {
  return { ok: false, httpStatus, latencyMs, errorCode, responseSnippet };
}

function pinnedLookup(address: string, family: number): LookupFunction {
  return (_hostname, options, callback) => {
    if (typeof options === 'object' && options !== null && options.all === true) {
      callback(null, [{ address, family }]);

      return;
    }

    callback(null, address, family);
  };
}

// Production HTTPS Webhook adapter with strict URL validation, deadline-bounded DNS resolution, full
// IPv4/IPv6 SSRF classification, pinned TCP socket connection (anti-DNS-rebinding), strict TLS SNI/cert
// validation, redirect refusal, 10s total deadline, 4 KiB read cap, and 1 KiB sanitized snippet truncation.
export class HttpWebhookSender extends WebhookSender {
  private readonly lookupDns: WebhookDnsLookup;
  private readonly requestFactory: WebhookHttpsRequestFactory;
  private readonly timeoutMs: number;
  private readonly nowMs: () => number;

  constructor(options: HttpWebhookSenderOptions = {}) {
    super();
    this.lookupDns = options.lookupDns ?? ((hostname) => dnsLookup(hostname, { all: true, order: 'verbatim' }));
    this.requestFactory = options.requestFactory ?? ((opts, cb) => https.request(opts, cb));
    this.timeoutMs = options.timeoutMs ?? WEBHOOK_HTTP_TIMEOUT_MS;
    this.nowMs = options.nowMs ?? (() => performance.now());
  }

  public async send(request: WebhookSendRequest): Promise<WebhookSendResult> {
    const started = this.nowMs();
    const elapsed = () => Math.max(0, Math.round(this.nowMs() - started));

    const validated = validateWebhookUrl(request.url);

    if (!validated.ok) {
      return failureResult('ssrf_blocked', elapsed());
    }

    const parsed = new URL(validated.url);
    const hostname = parsed.hostname;
    const path = `${parsed.pathname}${parsed.search}`;

    // Bound DNS resolution inside the same total timeout budget so slow DNS never hangs the worker.
    const dnsResult = await this.resolveWithTimeout(hostname);

    if (dnsResult.outcome === 'timeout') {
      return failureResult('timeout', elapsed());
    }

    if (dnsResult.outcome === 'failed' || dnsResult.addresses.length === 0) {
      return failureResult('dns_failed', elapsed());
    }

    // Reject if ANY resolved address is non-public (prevents multi-record SSRF bypasses).
    for (const entry of dnsResult.addresses) {
      if (!isPublicIpAddress(entry.address)) {
        return failureResult('ssrf_blocked', elapsed());
      }
    }

    const pinned = dnsResult.addresses[0];

    if (pinned === undefined) {
      return failureResult('dns_failed', elapsed());
    }

    const remainingTimeoutMs = this.timeoutMs - elapsed();

    if (remainingTimeoutMs <= 0) {
      return failureResult('timeout', elapsed());
    }

    return this.executePinnedHttps(hostname, path, pinned, request, remainingTimeoutMs, elapsed);
  }

  private async resolveWithTimeout(
    hostname: string,
  ): Promise<
    | { readonly outcome: 'ok'; readonly addresses: readonly LookupAddress[] }
    | { readonly outcome: 'timeout' }
    | { readonly outcome: 'failed' }
  > {
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const lookupPromise = this.lookupDns(hostname).then(
        (addresses) => ({ outcome: 'ok' as const, addresses }),
        () => ({ outcome: 'failed' as const }),
      );
      const timeoutPromise = new Promise<{ readonly outcome: 'timeout' }>((resolve) => {
        timer = setTimeout(() => resolve({ outcome: 'timeout' }), this.timeoutMs);
      });

      return await Promise.race([lookupPromise, timeoutPromise]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  private executePinnedHttps(
    hostname: string,
    path: string,
    pinned: LookupAddress,
    request: WebhookSendRequest,
    remainingTimeoutMs: number,
    elapsed: () => number,
  ): Promise<WebhookSendResult> {
    return new Promise<WebhookSendResult>((resolve) => {
      let settled = false;
      let timedOut = false;

      const finish = (result: WebhookSendResult) => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(deadline);
        resolve(result);
      };

      const bodyBuffer = Buffer.from(request.body, 'utf8');
      const req = this.requestFactory(
        {
          protocol: 'https:',
          hostname,
          port: 443,
          path,
          method: 'POST',
          headers: {
            ...request.headers,
            Host: hostname,
            'Content-Length': String(bodyBuffer.length),
          },
          // Never reuse sockets across connections so every attempt pins freshly to its validated IP.
          agent: false,
          rejectUnauthorized: true,
          servername: hostname,
          lookup: pinnedLookup(pinned.address, pinned.family),
        },
        (res) => {
          const statusCode = res.statusCode ?? 0;

          // Never follow 3xx redirects; destroy the stream immediately.
          if (statusCode >= 300 && statusCode < 400) {
            res.destroy();
            req.destroy();
            finish(failureResult('redirect_blocked', elapsed(), statusCode));

            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;
          let responseDone = false;

          const finalizeResponse = () => {
            responseDone = true;
            const ok = statusCode >= 200 && statusCode < 300;
            const snippet = sanitizeResponseSnippet(Buffer.concat(chunks));

            finish(
              ok
                ? { ok: true, httpStatus: statusCode, latencyMs: elapsed(), errorCode: null, responseSnippet: snippet }
                : failureResult('http_error', elapsed(), statusCode, snippet),
            );
          };

          res.on('data', (chunk: Buffer | string) => {
            if (settled) {
              return;
            }

            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
            const remaining = WEBHOOK_MAX_RESPONSE_READ_BYTES - totalBytes;

            if (buf.length >= remaining) {
              if (remaining > 0) {
                chunks.push(buf.subarray(0, remaining));
                totalBytes = WEBHOOK_MAX_RESPONSE_READ_BYTES;
              }

              responseDone = true;
              res.destroy();
              req.destroy();
              finalizeResponse();

              return;
            }

            chunks.push(buf);
            totalBytes += buf.length;
          });

          res.on('end', finalizeResponse);
          // A premature close before 'end' (and without hitting our own 4 KiB cap) means the peer aborted mid-response.
          res.on('close', () => {
            if (settled || responseDone) {
              return;
            }

            finish(
              failureResult(
                timedOut ? 'timeout' : 'network_error',
                elapsed(),
                statusCode > 0 ? statusCode : null,
                sanitizeResponseSnippet(Buffer.concat(chunks)),
              ),
            );
          });
          res.on('error', (error: Error) => {
            if (settled) {
              return;
            }

            finish(
              failureResult(
                timedOut ? 'timeout' : isTlsError(error) ? 'tls_error' : 'network_error',
                elapsed(),
                statusCode > 0 ? statusCode : null,
                sanitizeResponseSnippet(Buffer.concat(chunks)),
              ),
            );
          });
        },
      );

      const deadline = setTimeout(() => {
        timedOut = true;
        req.destroy(new Error('Webhook request timed out'));
        finish(failureResult('timeout', elapsed()));
      }, remainingTimeoutMs);

      req.on('error', (error: Error) => {
        if (settled) {
          return;
        }

        const errorCode: WebhookDeliveryErrorCode = timedOut
          ? 'timeout'
          : isTlsError(error)
            ? 'tls_error'
            : 'network_error';

        finish(failureResult(errorCode, elapsed()));
      });

      req.end(bodyBuffer);
    });
  }
}
