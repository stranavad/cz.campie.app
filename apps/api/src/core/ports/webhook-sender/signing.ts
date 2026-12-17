import { createHmac } from 'node:crypto';

import {
  isReservedWebhookHeaderName,
  WEBHOOK_SECRET_PREFIX,
  type WebhookCustomHeader,
  type WebhookEventType,
} from '@repo/schema/webhooks';

export const WEBHOOK_USER_AGENT = 'Campie-Webhooks/1.0';

export interface SignStandardWebhookInput {
  readonly webhookId: string;
  readonly timestampSeconds: number;
  readonly rawBody: string;
  readonly secret: string;
  readonly previousSecret?: string | null;
}

export interface BuildWebhookHeadersInput {
  readonly eventType: WebhookEventType;
  readonly webhookId: string;
  readonly timestampSeconds: number;
  readonly signatureHeader: string;
  readonly customHeaders?: readonly WebhookCustomHeader[];
}

function decodeWebhookSecret(secret: string): Buffer {
  const encoded = secret.startsWith(WEBHOOK_SECRET_PREFIX) ? secret.slice(WEBHOOK_SECRET_PREFIX.length) : secret;

  return Buffer.from(encoded, 'base64');
}

function computeSignature(secret: string, signedContent: string): string {
  const key = decodeWebhookSecret(secret);
  const digest = createHmac('sha256', key).update(signedContent, 'utf8').digest('base64');

  return `v1,${digest}`;
}

/**
 * Compute the Standard Webhooks HMAC-SHA256 `webhook-signature` header value (`v1,<base64>`).
 * When an active previous secret is provided during a 24-hour rotation window, emits both signatures
 * separated by a single space (`v1,<current> v1,<previous>`).
 * @param input event id, unix timestamp in seconds, exact serialized body, and secret(s)
 */
export function signStandardWebhook(input: SignStandardWebhookInput): string {
  const signedContent = `${input.webhookId}.${input.timestampSeconds}.${input.rawBody}`;
  const current = computeSignature(input.secret, signedContent);

  if (input.previousSecret !== undefined && input.previousSecret !== null && input.previousSecret !== '') {
    return `${current} ${computeSignature(input.previousSecret, signedContent)}`;
  }

  return current;
}

/**
 * Build the complete HTTP header map for an outbound Webhook request, defensively filtering custom
 * headers against the reserved-header blocklist before setting Standard Webhooks and Campie headers.
 * @param input event metadata, signature header, and optional decrypted custom headers
 */
export function buildWebhookHeaders(input: BuildWebhookHeadersInput): Record<string, string> {
  const headers: Record<string, string> = {};

  for (const header of input.customHeaders ?? []) {
    if (!isReservedWebhookHeaderName(header.name)) {
      headers[header.name] = header.value;
    }
  }

  headers['Content-Type'] = 'application/json; charset=utf-8';
  headers['User-Agent'] = WEBHOOK_USER_AGENT;
  headers['X-Campie-Event'] = input.eventType;
  headers['webhook-id'] = input.webhookId;
  headers['webhook-timestamp'] = String(input.timestampSeconds);
  headers['webhook-signature'] = input.signatureHeader;

  return headers;
}
