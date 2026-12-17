import { describe, expect, it } from 'vitest';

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
});
