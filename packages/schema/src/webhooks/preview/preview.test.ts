import { describe, expect, it } from 'vitest';

import { getWebhookEnvelopeSchema } from '../events/event-payloads.schema.ts';
import {
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_OPERATIONAL_EVENT_TYPES,
  WEBHOOK_PAYLOAD_LEVELS,
} from '../events/webhook-constants.schema.ts';
import { buildWebhookSamplePayload } from './sample-payload.ts';
import { generateWebhookTypeScriptTypes } from './typescript-types.ts';

describe('webhook sample payloads and TypeScript preview generator', () => {
  it('produces Zod-valid deterministic samples for every event, payload level, and download-URL toggle', () => {
    for (const eventType of WEBHOOK_EVENT_TYPES) {
      for (const payloadLevel of WEBHOOK_PAYLOAD_LEVELS) {
        for (const includeDownloadUrls of [false, true]) {
          const sample = buildWebhookSamplePayload(eventType, payloadLevel, includeDownloadUrls);
          const schema = getWebhookEnvelopeSchema(eventType, payloadLevel);

          expect(schema.parse(sample)).toEqual(sample);
          expect(sample.apiVersion).toBe('v1');
          expect(sample.eventType).toBe(eventType);
          expect(sample.payloadLevel).toBe(payloadLevel);
        }
      }

      const minimalSerialized = JSON.stringify(buildWebhookSamplePayload(eventType, 'minimal', true));
      expect(minimalSerialized).not.toContain('downloadUrl');
      expect(minimalSerialized).not.toContain('jana.ukazkova@example.test');
      expect(minimalSerialized).not.toContain('Jakub');
      expect(minimalSerialized).not.toContain('Jana');
      expect(minimalSerialized).not.toContain('+420 600 000 001');
      expect(minimalSerialized).not.toContain('150712/0009');

      const standardSerialized = JSON.stringify(buildWebhookSamplePayload(eventType, 'standard', true));
      expect(standardSerialized).not.toContain('150712/0009');
      expect(standardSerialized).not.toContain('healthNote');
      expect(standardSerialized).not.toContain('sensitiveAnswers');
      expect(standardSerialized).not.toContain('Ukázkový lék');
      expect(standardSerialized).not.toContain('Ahoj Kubo');
    }
  });

  it('scopes downloadUrl properly across standard vs full for health and camp letter files', () => {
    const standardHealth = buildWebhookSamplePayload('health_record.completed', 'standard', true);
    expect(JSON.stringify(standardHealth)).not.toContain('downloadUrl');

    const fullHealth = buildWebhookSamplePayload('health_record.completed', 'full', true);
    expect(JSON.stringify(fullHealth)).toContain('downloadUrl');

    const standardLetter = buildWebhookSamplePayload('camp_letter.submitted', 'standard', true);
    expect(JSON.stringify(standardLetter)).not.toContain('downloadUrl');

    const fullLetter = buildWebhookSamplePayload('camp_letter.submitted', 'full', true);
    expect(JSON.stringify(fullLetter)).toContain('downloadUrl');

    const standardReg = buildWebhookSamplePayload('registration.created', 'standard', true);
    expect(JSON.stringify(standardReg)).toContain('downloadUrl');

    const standardRegNoUrls = buildWebhookSamplePayload('registration.created', 'standard', false);
    expect(JSON.stringify(standardRegNoUrls)).not.toContain('downloadUrl');
  });

  it('enforces standard schema defense-in-depth rejecting downloadUrl on health documents', () => {
    const schema = getWebhookEnvelopeSchema('document.uploaded', 'standard');
    const base = buildWebhookSamplePayload('document.uploaded', 'standard', true);
    const tampered = {
      ...base,
      data: {
        ...base.data,
        isHealth: true,
      },
    };

    expect(schema.safeParse(tampered).success).toBe(false);
  });

  it('generates clean TypeScript types reflecting selected events, payload level and download-URL toggle', () => {
    const minimalTs = generateWebhookTypeScriptTypes(['registration.created', 'payment.recorded'], 'minimal', true);
    expect(minimalTs).toContain("payloadLevel: 'minimal'");
    expect(minimalTs).toContain('export type RegistrationCreatedWebhookEvent');
    expect(minimalTs).toContain('export type PaymentRecordedWebhookEvent');
    expect(minimalTs).toContain('export type CampieWebhookEvent');
    expect(minimalTs).not.toContain('variableSymbol');
    expect(minimalTs).not.toContain('downloadUrl');

    const standardTs = generateWebhookTypeScriptTypes(
      ['registration.created', 'health_record.completed', 'camp_letter.submitted'],
      'standard',
      true,
    );
    expect(standardTs).toContain('WebhookFileWithDownloadUrl');
    expect(standardTs).toContain('attachments: WebhookFileMetadata[]');
    expect(standardTs).toContain('photo: WebhookFileMetadata | null');
    expect(standardTs).not.toContain('birthNumber');
    expect(standardTs).not.toContain('medications:');
    expect(standardTs).not.toContain('recipientTitle');

    const fullTs = generateWebhookTypeScriptTypes(WEBHOOK_OPERATIONAL_EVENT_TYPES, 'full', true);
    expect(fullTs).toContain('birthNumber: string | null');
    expect(fullTs).toContain('medications: Array<');
    expect(fullTs).toContain('recipientTitle: string');
    expect(fullTs).toContain('attachments: WebhookFileWithDownloadUrl[]');
    expect(fullTs).toContain('photo: WebhookFileWithDownloadUrl | null');
  });
});
