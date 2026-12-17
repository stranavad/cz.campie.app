import type { WebhookDeliveryErrorCode } from '@repo/schema/webhooks';

export interface WebhookSendRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface WebhookSendResult {
  readonly ok: boolean;
  readonly httpStatus: number | null;
  readonly latencyMs: number;
  readonly errorCode: WebhookDeliveryErrorCode | null;
  readonly responseSnippet: string | null;
}

// Port for outbound HTTPS Webhook delivery. Production uses HttpWebhookSender with SSRF IP-pinning;
// tests use FakeWebhookSender so network-guard stays active.
export abstract class WebhookSender {
  public abstract send(request: WebhookSendRequest): Promise<WebhookSendResult>;
}
