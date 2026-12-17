import { describe, expect, it } from 'vitest';

import { buildWebhookSamplePayload, WEBHOOK_EVENT_TYPES, WEBHOOK_PAYLOAD_LEVELS } from '@repo/schema/webhooks';

import { buildExternalV1OpenApiDocument, expressPathToOpenApi, EXTERNAL_V1_OPERATIONS } from './openapi.ts';

describe('buildExternalV1OpenApiDocument', () => {
  it('generates a deterministic, valid OpenAPI 3.1.0 document covering every registered v1 operation', () => {
    const first = buildExternalV1OpenApiDocument();
    const second = buildExternalV1OpenApiDocument();

    expect(first).toEqual(second);
    expect(first.openapi).toBe('3.1.0');
    expect(first.info.version).toBe('1.0.0');
    expect(first.servers.map((s) => s.url)).toEqual(['https://api.campie.cz', 'http://api.localhost']);
    expect(first.security).toEqual([{ bearerAuth: [] }]);
    expect(first.components.securitySchemes.bearerAuth).toMatchObject({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'cmp_<token>',
    });
    expect(first.components.parameters.ClientIpHeader).toMatchObject({
      name: 'X-Client-Ip',
      in: 'header',
      required: false,
    });
    expect(first.components.schemas.ErrorResponse).toMatchObject({
      type: 'object',
      properties: expect.objectContaining({
        statusCode: expect.anything(),
        code: expect.anything(),
        message: expect.anything(),
      }),
    });

    for (const entry of EXTERNAL_V1_OPERATIONS) {
      const path = expressPathToOpenApi(entry.kind === 'json' ? entry.endpoint.path : entry.path);
      const method = (entry.kind === 'json' ? entry.endpoint.method : entry.method).toLowerCase();
      const operation = first.paths[path]?.[method] as Record<string, unknown> | undefined;

      expect(operation).toBeDefined();
      expect(operation?.operationId).toBe(entry.operationId);
      expect(operation?.parameters).toEqual(
        expect.arrayContaining([{ $ref: '#/components/parameters/ClientIpHeader' }]),
      );
    }

    // Binary declaration PDF endpoint is documented as application/pdf.
    const pdfOp = first.paths['/v1/camps/{campSlug}/declarations/{declarationId}/file']?.get as {
      responses: Record<string, { content?: Record<string, unknown> }>;
    };
    expect(pdfOp.responses['200']?.content?.['application/pdf']).toEqual({
      schema: { type: 'string', format: 'binary' },
    });
  });

  it('maintains 1:1 event parity between WEBHOOK_EVENT_TYPES and OpenAPI 3.1 webhooks across all payload levels', () => {
    const doc = buildExternalV1OpenApiDocument();

    // Exact 1:1 parity: no undocumented event and no stale unknown event.
    expect(Object.keys(doc.webhooks).sort()).toEqual([...WEBHOOK_EVENT_TYPES].sort());
    expect(Object.keys(doc.webhooks)).toHaveLength(16);

    // All 5 Standard Webhooks / Campie headers are registered as reusable parameters.
    expect(doc.components.parameters).toMatchObject({
      WebhookIdHeader: { name: 'webhook-id', in: 'header', required: true },
      WebhookTimestampHeader: { name: 'webhook-timestamp', in: 'header', required: true },
      WebhookSignatureHeader: { name: 'webhook-signature', in: 'header', required: true },
      WebhookEventHeader: { name: 'X-Campie-Event', in: 'header', required: true },
      WebhookUserAgentHeader: { name: 'User-Agent', in: 'header', required: true },
    });

    // Integrator guide covers Standard Webhooks HMAC verification, rotation, n8n headers, retries and v1 additive policy.
    expect(doc.info.description).toContain('webhook-signature');
    expect(doc.info.description).toContain('timingSafeEqual');
    expect(doc.info.description).toContain('n8n');
    expect(doc.info.description).toContain('30s, 2m, 10m, 30m, 1h, 3h, 6h, 12h');
    expect(doc.info.description).toContain('additive-only');

    // No em-dashes anywhere in the generated OpenAPI specification.
    expect(JSON.stringify(doc)).not.toContain('\u2014');

    for (const eventType of WEBHOOK_EVENT_TYPES) {
      const postOp = doc.webhooks[eventType]?.post as {
        tags: string[];
        security: unknown[];
        parameters: { $ref: string }[];
        requestBody: {
          required: boolean;
          content: {
            'application/json': {
              schema: {
                oneOf: { $ref: string }[];
                discriminator: { propertyName: string; mapping: Record<string, string> };
              };
              examples: Record<string, { value: unknown }>;
            };
          };
        };
        responses: Record<string, unknown>;
      };

      expect(postOp).toBeDefined();
      expect(postOp.tags).toEqual(['Webhooks']);
      expect(postOp.security).toEqual([]);
      expect(postOp.parameters).toEqual(
        expect.arrayContaining([
          { $ref: '#/components/parameters/WebhookIdHeader' },
          { $ref: '#/components/parameters/WebhookTimestampHeader' },
          { $ref: '#/components/parameters/WebhookSignatureHeader' },
          { $ref: '#/components/parameters/WebhookEventHeader' },
          { $ref: '#/components/parameters/WebhookUserAgentHeader' },
        ]),
      );

      const jsonContent = postOp.requestBody.content['application/json'];
      expect(postOp.requestBody.required).toBe(true);
      expect(jsonContent.schema.discriminator.propertyName).toBe('payloadLevel');
      expect(jsonContent.schema.oneOf).toHaveLength(WEBHOOK_PAYLOAD_LEVELS.length);

      for (const level of WEBHOOK_PAYLOAD_LEVELS) {
        const ref = jsonContent.schema.discriminator.mapping[level];
        expect(ref).toMatch(/^#\/components\/schemas\/Webhook/);
        const schemaName = ref?.replace('#/components/schemas/', '') ?? '';
        expect(doc.components.schemas[schemaName]).toMatchObject({
          type: 'object',
          properties: expect.objectContaining({
            apiVersion: expect.anything(),
            eventId: expect.anything(),
            eventType: expect.anything(),
            payloadLevel: expect.anything(),
            data: expect.anything(),
          }),
        });
        expect(jsonContent.examples[level]?.value).toEqual(buildWebhookSamplePayload(eventType, level, false));
      }

      expect(Object.keys(postOp.responses)).toEqual(expect.arrayContaining(['2XX', '3XX', '4XX', '5XX']));
    }

    // File-bearing events include download-URL examples when standard/full adds downloadUrl.
    const docUploadedPost = doc.webhooks['document.uploaded']?.post as
      | { requestBody: { content: { 'application/json': { examples: Record<string, { value: unknown }> } } } }
      | undefined;
    const docUploadedExamples = docUploadedPost?.requestBody.content['application/json'].examples;
    expect(docUploadedExamples?.standardWithDownloadUrls?.value).toEqual(
      buildWebhookSamplePayload('document.uploaded', 'standard', true),
    );

    const healthCompletedPost = doc.webhooks['health_record.completed']?.post as
      | { requestBody: { content: { 'application/json': { examples: Record<string, { value: unknown }> } } } }
      | undefined;
    const healthCompletedExamples = healthCompletedPost?.requestBody.content['application/json'].examples;
    // Health record attachments never get download URLs on standard, only on full.
    expect(healthCompletedExamples?.standardWithDownloadUrls).toBeUndefined();
    expect(healthCompletedExamples?.fullWithDownloadUrls?.value).toEqual(
      buildWebhookSamplePayload('health_record.completed', 'full', true),
    );
  });
});
