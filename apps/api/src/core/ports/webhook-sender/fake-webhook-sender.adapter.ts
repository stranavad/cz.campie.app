import type { WebhookDeliveryErrorCode } from '@repo/schema/webhooks';

import type { Clock } from '../clock/clock.port.ts';
import { WebhookSender, type WebhookSendRequest, type WebhookSendResult } from './webhook-sender.port.ts';

export interface SentWebhook {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly json: unknown;
  readonly timestamp: Date;
}

export type FakeWebhookResponseSpec =
  | Partial<WebhookSendResult>
  | ((request: SentWebhook) => Partial<WebhookSendResult> | Promise<Partial<WebhookSendResult>>);

const DEFAULT_OK_RESULT: WebhookSendResult = {
  ok: true,
  httpStatus: 200,
  latencyMs: 25,
  errorCode: null,
  responseSnippet: '{"received":true}',
};

function materializeResult(partial: Partial<WebhookSendResult>): WebhookSendResult {
  const httpStatus = partial.httpStatus ?? (partial.ok === false ? 500 : 200);
  const ok =
    partial.ok ?? (partial.errorCode === undefined && httpStatus !== null && httpStatus >= 200 && httpStatus < 300);
  const errorCode: WebhookDeliveryErrorCode | null =
    partial.errorCode !== undefined ? partial.errorCode : ok ? null : 'http_error';

  return {
    ok,
    httpStatus:
      partial.httpStatus === undefined ? (ok ? 200 : errorCode === 'http_error' ? 500 : null) : partial.httpStatus,
    latencyMs: partial.latencyMs ?? 25,
    errorCode,
    responseSnippet: partial.responseSnippet ?? (ok ? '{"received":true}' : null),
  };
}

// In-memory test adapter recording every outbound Webhook request without opening any network socket.
export class FakeWebhookSender extends WebhookSender {
  public readonly sent: SentWebhook[] = [];
  private readonly queue: FakeWebhookResponseSpec[] = [];
  private defaultSpec: FakeWebhookResponseSpec = DEFAULT_OK_RESULT;

  constructor(private readonly clock?: Clock) {
    super();
  }

  public async send(request: WebhookSendRequest): Promise<WebhookSendResult> {
    let json: unknown = null;

    try {
      json = JSON.parse(request.body) as unknown;
    } catch {
      json = null;
    }

    const recorded: SentWebhook = {
      url: request.url,
      headers: { ...request.headers },
      body: request.body,
      json,
      timestamp: this.clock?.now() ?? new Date(0),
    };
    this.sent.push(recorded);

    const spec = this.queue.shift() ?? this.defaultSpec;
    const partial = typeof spec === 'function' ? await spec(recorded) : spec;

    return materializeResult(partial);
  }

  /**
   * Queue one or more scripted responses for upcoming sends, in FIFO order.
   * @param responses responses to return next
   */
  public enqueueResponse(...responses: FakeWebhookResponseSpec[]): void {
    this.queue.push(...responses);
  }

  /**
   * Set the fallback response used once queued responses are exhausted.
   * @param response default response spec
   */
  public setDefaultResponse(response: FakeWebhookResponseSpec): void {
    this.defaultSpec = response;
  }

  /**
   * Clear recorded requests, queued responses, and restore default 200 OK behavior.
   */
  public reset(): void {
    this.sent.length = 0;
    this.queue.length = 0;
    this.defaultSpec = DEFAULT_OK_RESULT;
  }
}
