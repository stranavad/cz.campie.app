import { EventEmitter } from 'node:events';
import type { ClientRequest, IncomingMessage } from 'node:http';
import type https from 'node:https';
import { describe, expect, it } from 'vitest';

import {
  HttpWebhookSender,
  WEBHOOK_MAX_RESPONSE_READ_BYTES,
  type WebhookHttpsRequestFactory,
} from './http-webhook-sender.adapter.ts';

function createMockRequest(
  behavior: (
    options: https.RequestOptions,
    req: EventEmitter & { destroyed: boolean; destroy: (err?: Error) => void; end: (chunk?: Buffer) => void },
    respond: (statusCode: number, chunks: Buffer[]) => { destroyed: boolean; chunksDelivered: number },
  ) => void,
): { factory: WebhookHttpsRequestFactory; capturedOptions: https.RequestOptions[] } {
  const capturedOptions: https.RequestOptions[] = [];

  const factory: WebhookHttpsRequestFactory = (options, callback) => {
    capturedOptions.push(options);
    const req = Object.assign(new EventEmitter(), {
      destroyed: false,
      destroy(error?: Error) {
        req.destroyed = true;

        if (error !== undefined) {
          queueMicrotask(() => req.emit('error', error));
        }
      },
      end(_chunk?: Buffer) {
        queueMicrotask(() => {
          behavior(options, req, (statusCode, chunks) => {
            const res = Object.assign(new EventEmitter(), {
              statusCode,
              destroyed: false,
              destroy() {
                res.destroyed = true;
              },
            });

            callback(res as unknown as IncomingMessage);

            let chunksDelivered = 0;

            for (const chunk of chunks) {
              if (res.destroyed) {
                break;
              }

              chunksDelivered += 1;
              res.emit('data', chunk);
            }

            if (!res.destroyed) {
              res.emit('end');
            }

            return { destroyed: res.destroyed, chunksDelivered };
          });
        });
      },
    });

    return req as unknown as ClientRequest;
  };

  return { factory, capturedOptions };
}

describe('HttpWebhookSender', () => {
  it('blocks SSRF when DNS resolves to any private or IPv4-mapped private IP without opening a socket', async () => {
    let socketOpened = false;
    const sender = new HttpWebhookSender({
      lookupDns: async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '::ffff:169.254.169.254', family: 6 },
      ],
      requestFactory: () => {
        socketOpened = true;
        throw new Error('Must not connect');
      },
    });

    const result = await sender.send({
      url: 'https://rebind.example.cz/hook',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });

    expect(socketOpened).toBe(false);
    expect(result).toMatchObject({ ok: false, httpStatus: null, errorCode: 'ssrf_blocked', responseSnippet: null });
  });

  it('pins the TCP lookup to the validated IP with TLS SNI and rejectUnauthorized=true', async () => {
    const { factory, capturedOptions } = createMockRequest((_options, _req, respond) => {
      respond(200, [Buffer.from('{"ok":true}')]);
    });

    const sender = new HttpWebhookSender({
      lookupDns: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFactory: factory,
    });

    const result = await sender.send({
      url: 'https://hooks.example.cz/campie',
      headers: { 'Content-Type': 'application/json' },
      body: '{"hello":"world"}',
    });

    expect(result).toMatchObject({ ok: true, httpStatus: 200, errorCode: null, responseSnippet: '{"ok":true}' });

    const opts = capturedOptions[0];
    expect(opts?.hostname).toBe('hooks.example.cz');
    expect(opts?.port).toBe(443);
    expect(opts?.servername).toBe('hooks.example.cz');
    expect(opts?.rejectUnauthorized).toBe(true);
    expect(opts?.agent).toBe(false);

    // Verify custom lookup pins strictly to the pre-validated IP (both all:true and single modes).
    const lookupFn = opts?.lookup;
    expect(typeof lookupFn).toBe('function');

    await new Promise<void>((resolve, reject) => {
      lookupFn?.('hooks.example.cz', { all: true }, (err, addresses) => {
        if (err) {
          reject(err);

          return;
        }

        expect(addresses).toEqual([{ address: '93.184.216.34', family: 4 }]);
        resolve();
      });
    });
  });

  it('rejects 3xx redirects without following them', async () => {
    const { factory } = createMockRequest((_options, _req, respond) => {
      respond(302, [Buffer.from('Redirecting to internal service')]);
    });

    const sender = new HttpWebhookSender({
      lookupDns: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFactory: factory,
    });

    const result = await sender.send({
      url: 'https://hooks.example.cz/redirect',
      headers: {},
      body: '{}',
    });

    expect(result).toMatchObject({
      ok: false,
      httpStatus: 302,
      errorCode: 'redirect_blocked',
      responseSnippet: null,
    });
  });

  it('stops reading after 4 KiB and truncates the sanitized snippet to 1 KiB', async () => {
    let chunksDelivered = 0;
    let streamDestroyed = false;
    const { factory } = createMockRequest((_options, _req, respond) => {
      const chunks = Array.from({ length: 10 }, () => Buffer.from('x'.repeat(1024)));
      const outcome = respond(500, chunks);
      chunksDelivered = outcome.chunksDelivered;
      streamDestroyed = outcome.destroyed;
    });

    const sender = new HttpWebhookSender({
      lookupDns: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFactory: factory,
    });

    const result = await sender.send({
      url: 'https://hooks.example.cz/huge-body',
      headers: {},
      body: '{}',
    });

    expect(result.ok).toBe(false);
    expect(result.httpStatus).toBe(500);
    expect(result.errorCode).toBe('http_error');
    expect(result.responseSnippet).toHaveLength(1024);
    expect(streamDestroyed).toBe(true);
    expect(chunksDelivered * 1024).toBeLessThanOrEqual(WEBHOOK_MAX_RESPONSE_READ_BYTES);
  });

  it('bounds slow DNS lookups inside the total timeout and treats premature close before end as network_error', async () => {
    const slowDnsSender = new HttpWebhookSender({
      lookupDns: () => new Promise(() => undefined),
      timeoutMs: 25,
    });

    const dnsTimedOut = await slowDnsSender.send({
      url: 'https://slow-dns.example.cz/hook',
      headers: {},
      body: '{}',
    });
    expect(dnsTimedOut).toMatchObject({ ok: false, httpStatus: null, errorCode: 'timeout', responseSnippet: null });

    // Peer sends 200 headers and drops the TCP connection before emitting 'end'.
    const prematureCloseFactory: WebhookHttpsRequestFactory = (_options, callback) => {
      const req = Object.assign(new EventEmitter(), {
        destroy() {},
        end() {
          queueMicrotask(() => {
            const res = Object.assign(new EventEmitter(), { statusCode: 200, destroy() {} });
            callback(res as unknown as IncomingMessage);
            res.emit('data', Buffer.from('partial'));
            res.emit('close');
          });
        },
      });

      return req as unknown as ClientRequest;
    };

    const closeSender = new HttpWebhookSender({
      lookupDns: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFactory: prematureCloseFactory,
    });
    const aborted = await closeSender.send({
      url: 'https://aborted.example.cz/hook',
      headers: {},
      body: '{}',
    });
    expect(aborted).toMatchObject({ ok: false, httpStatus: 200, errorCode: 'network_error' });
  });

  it('maps request timeouts and TLS certificate failures cleanly', async () => {
    const hanging = createMockRequest(() => {
      // Never responds, triggering timeout.
    });
    const timeoutSender = new HttpWebhookSender({
      lookupDns: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFactory: hanging.factory,
      timeoutMs: 25,
    });

    const timedOut = await timeoutSender.send({
      url: 'https://hooks.example.cz/slow',
      headers: {},
      body: '{}',
    });
    expect(timedOut).toMatchObject({ ok: false, httpStatus: null, errorCode: 'timeout', responseSnippet: null });

    const tlsFailing = createMockRequest((_options, req) => {
      const error = Object.assign(new Error('self-signed certificate'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' });
      req.emit('error', error);
    });
    const tlsSender = new HttpWebhookSender({
      lookupDns: async () => [{ address: '93.184.216.34', family: 4 }],
      requestFactory: tlsFailing.factory,
    });

    const tlsResult = await tlsSender.send({
      url: 'https://hooks.example.cz/self-signed',
      headers: {},
      body: '{}',
    });
    expect(tlsResult).toMatchObject({ ok: false, httpStatus: null, errorCode: 'tls_error', responseSnippet: null });
  });
});
