import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { buildWebhookHeaders, signStandardWebhook, WEBHOOK_USER_AGENT } from './signing.ts';

describe('Standard Webhooks signing', () => {
  const secretBytes = Buffer.from('MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', 'base64');
  const secret = `whsec_${secretBytes.toString('base64')}`;
  const previousSecret = `whsec_${Buffer.from('previous-secret-32-bytes-value!!', 'utf8').toString('base64')}`;

  it('produces Standard Webhooks v1,<base64> HMAC-SHA256 signature over id.timestamp.body', () => {
    const webhookId = 'msg_p5jXN8AQM9LWM0D4loKWxJek';
    const timestampSeconds = 1614265330;
    const rawBody = '{"test": 2432232314}';

    const expected = `v1,${createHmac('sha256', secretBytes).update(`${webhookId}.${timestampSeconds}.${rawBody}`, 'utf8').digest('base64')}`;
    const signature = signStandardWebhook({ webhookId, timestampSeconds, rawBody, secret });

    expect(signature).toBe(expected);
  });

  it('emits space-separated dual signatures during a 24-hour secret rotation window', () => {
    const webhookId = '0195a000-0000-7000-8000-000000000001';
    const timestampSeconds = 1800000000;
    const rawBody = '{"apiVersion":"v1"}';

    const singleCurrent = signStandardWebhook({ webhookId, timestampSeconds, rawBody, secret });
    const singlePrevious = signStandardWebhook({ webhookId, timestampSeconds, rawBody, secret: previousSecret });
    const dual = signStandardWebhook({ webhookId, timestampSeconds, rawBody, secret, previousSecret });

    expect(dual).toBe(`${singleCurrent} ${singlePrevious}`);
  });

  it('builds Standard Webhooks and Campie headers while defensively stripping reserved custom headers', () => {
    const headers = buildWebhookHeaders({
      eventType: 'registration.created',
      webhookId: '0195a000-0000-7000-8000-000000000001',
      timestampSeconds: 1800000000,
      signatureHeader: 'v1,abc123',
      customHeaders: [
        { name: 'Authorization', value: 'Bearer my-token' },
        { name: 'X-Api-Key', value: 'key-123' },
        { name: 'webhook-signature', value: 'forged' },
        { name: 'Host', value: 'evil.example.com' },
        { name: 'X-Campie-Event', value: 'fake.event' },
      ],
    });

    expect(headers).toEqual({
      Authorization: 'Bearer my-token',
      'X-Api-Key': 'key-123',
      'Content-Type': 'application/json; charset=utf-8',
      'User-Agent': WEBHOOK_USER_AGENT,
      'X-Campie-Event': 'registration.created',
      'webhook-id': '0195a000-0000-7000-8000-000000000001',
      'webhook-timestamp': '1800000000',
      'webhook-signature': 'v1,abc123',
    });
  });
});
