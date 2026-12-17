import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { RequestMethod } from '@nestjs/common/enums/request-method.enum.js';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import { buildExternalV1OpenApiDocument, expressPathToOpenApi } from '@repo/schema/external-v1';
import { WEBHOOK_EVENT_TYPES } from '@repo/schema/webhooks';

import { Access } from '../../core/access/access.decorator.ts';
import { useTestApp } from '../../testing/test-app.ts';

describe('external API v1 OpenAPI, Swagger UI and route parity', () => {
  const { app, http } = useTestApp();

  it('serves valid OpenAPI 3.1 JSON publicly without an API key', async () => {
    const response = await http().get('/api/v1/openapi.json').expect(200);

    expect(response.headers['cache-control']).toContain('public');
    expect(response.body).toEqual(buildExternalV1OpenApiDocument());
    expect(response.body.openapi).toBe('3.1.0');
    expect(Object.keys(response.body.webhooks as Record<string, unknown>).sort()).toEqual(
      [...WEBHOOK_EVENT_TYPES].sort(),
    );
  });

  it('serves Swagger UI and locally bundled assets publicly without any external CDN references', async () => {
    const html = await http().get('/api/v1/docs').expect(200);

    expect(html.headers['content-type']).toContain('text/html');
    expect(html.headers['content-security-policy']).toContain("script-src 'self'");
    expect(html.text).toContain('/v1/docs/swagger-ui.css');
    expect(html.text).toContain('/v1/docs/swagger-ui-bundle.js');
    expect(html.text).toContain('/v1/docs/swagger-ui-standalone-preset.js');
    expect(html.text).toContain('/v1/docs/swagger-init.js');
    expect(html.text).not.toMatch(/https?:\/\//);

    const initJs = await http().get('/api/v1/docs/swagger-init.js').expect(200);
    expect(initJs.headers['content-type']).toContain('application/javascript');
    expect(initJs.text).toContain('/v1/openapi.json');

    const bundleJs = await http().get('/api/v1/docs/swagger-ui-bundle.js').expect(200);
    expect(bundleJs.headers['content-type']).toContain('application/javascript');
    expect(bundleJs.text.length).toBeGreaterThan(100_000);

    const css = await http().get('/api/v1/docs/swagger-ui.css').expect(200);
    expect(css.headers['content-type']).toContain('text/css');

    // Non-allowlisted or traversal filenames return 404.
    await http().get('/api/v1/docs/package.json').expect(404);
    await http().get('/api/v1/docs/unknown.js').expect(404);
  });

  it('maintains 1:1 route parity between all @Access(api-key) /v1 NestJS routes and the OpenAPI specification', async () => {
    const discovery = app().get(DiscoveryService);
    const reflector = app().get(Reflector);
    const scanner = app().get(MetadataScanner);

    const controllerRoutes = new Set<string>();

    for (const wrapper of discovery.getControllers()) {
      const metatype = wrapper.metatype;

      if (!metatype || reflector.get(Access, metatype) !== 'api-key') {
        continue;
      }

      const controllerPath = reflector.get<string | undefined>(PATH_METADATA, metatype) ?? '';
      const prototype: unknown = metatype.prototype;

      if (typeof prototype !== 'object' || prototype === null) {
        continue;
      }

      for (const methodName of scanner.getAllMethodNames(prototype)) {
        const handler: unknown = Reflect.get(prototype, methodName);

        if (typeof handler !== 'function') {
          continue;
        }

        const routePath = reflector.get<string | undefined>(PATH_METADATA, handler);
        const requestMethod = reflector.get<RequestMethod | undefined>(METHOD_METADATA, handler);

        if (routePath === undefined || requestMethod === undefined) {
          continue;
        }

        const joined = `/${[controllerPath, routePath].filter((p) => p !== '' && p !== '/').join('/')}`.replaceAll(
          /\/+/g,
          '/',
        );

        if (!joined.startsWith('/v1/')) {
          continue;
        }

        controllerRoutes.add(`${RequestMethod[requestMethod].toUpperCase()} ${expressPathToOpenApi(joined)}`);
      }
    }

    const openApiDoc = buildExternalV1OpenApiDocument();
    const documentedRoutes = new Set<string>();

    for (const [path, methods] of Object.entries(openApiDoc.paths)) {
      for (const method of Object.keys(methods)) {
        documentedRoutes.add(`${method.toUpperCase()} ${path}`);
      }
    }

    expect([...controllerRoutes].sort()).toEqual([...documentedRoutes].sort());
    expect(controllerRoutes.size).toBeGreaterThanOrEqual(10);

    // Also verify the committed openapi/v1.json snapshot matches the generated spec.
    const snapshotPath = resolve(process.cwd(), '../../openapi/v1.json');
    const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8')) as unknown;
    expect(snapshot).toEqual(openApiDoc);
  });
});
