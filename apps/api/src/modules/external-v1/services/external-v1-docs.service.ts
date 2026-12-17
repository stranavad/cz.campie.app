import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Injectable, NotFoundException } from '@nestjs/common';

import { buildExternalV1OpenApiDocument, type OpenApi31Document } from '@repo/schema/external-v1';

const require = createRequire(import.meta.url);
const SWAGGER_UI_DIST_DIR = dirname(require.resolve('swagger-ui-dist/package.json'));

const ALLOWED_ASSETS: Readonly<Record<string, string>> = {
  'swagger-ui.css': 'text/css; charset=utf-8',
  'index.css': 'text/css; charset=utf-8',
  'swagger-ui-bundle.js': 'application/javascript; charset=utf-8',
  'swagger-ui-standalone-preset.js': 'application/javascript; charset=utf-8',
  'favicon-32x32.png': 'image/png',
  'favicon-16x16.png': 'image/png',
};

const SWAGGER_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Campie External Registration API &amp; Outbound Webhooks v1</title>
    <link rel="icon" type="image/png" href="/v1/docs/favicon-32x32.png" sizes="32x32" />
    <link rel="icon" type="image/png" href="/v1/docs/favicon-16x16.png" sizes="16x16" />
    <link rel="stylesheet" href="/v1/docs/swagger-ui.css" />
    <link rel="stylesheet" href="/v1/docs/index.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/v1/docs/swagger-ui-bundle.js" defer></script>
    <script src="/v1/docs/swagger-ui-standalone-preset.js" defer></script>
    <script src="/v1/docs/swagger-init.js" defer></script>
  </body>
</html>
`;

const SWAGGER_INIT_JS = `window.addEventListener('load', function () {
  var specUrl = window.location.pathname.startsWith('/api/v1/') ? '/api/v1/openapi.json' : '/v1/openapi.json';
  window.ui = window.SwaggerUIBundle({
    url: specUrl,
    dom_id: '#swagger-ui',
    deepLinking: true,
    persistAuthorization: true,
    presets: [window.SwaggerUIBundle.presets.apis, window.SwaggerUIStandalonePreset],
    layout: 'BaseLayout',
  });
});
`;

export interface StaticDocsAsset {
  readonly contentType: string;
  readonly body: Buffer;
}

@Injectable()
export class ExternalV1DocsService {
  private readonly openApiDocument: OpenApi31Document = buildExternalV1OpenApiDocument();
  private readonly assetCache = new Map<string, StaticDocsAsset>();

  /**
   * Return the cached OpenAPI 3.1.0 specification generated from the `/v1` Zod contracts.
   */
  public getOpenApiDocument(): OpenApi31Document {
    return this.openApiDocument;
  }

  /**
   * Return the CSP-clean Swagger UI HTML page pointing exclusively to locally bundled assets.
   */
  public getSwaggerHtml(): string {
    return SWAGGER_HTML;
  }

  /**
   * Load an allowlisted Swagger UI asset from the local `swagger-ui-dist` package or our init script.
   * @param asset filename requested under `/v1/docs/:asset`
   * @throws {NotFoundException} when the asset is not on the allowlist
   */
  public async getAsset(asset: string): Promise<StaticDocsAsset> {
    if (asset === 'swagger-init.js') {
      return { contentType: 'application/javascript; charset=utf-8', body: Buffer.from(SWAGGER_INIT_JS, 'utf8') };
    }

    if (!Object.hasOwn(ALLOWED_ASSETS, asset)) {
      throw new NotFoundException();
    }

    const cached = this.assetCache.get(asset);

    if (cached !== undefined) {
      return cached;
    }

    const contentType = ALLOWED_ASSETS[asset];

    if (contentType === undefined) {
      throw new NotFoundException();
    }

    const body = await readFile(join(SWAGGER_UI_DIST_DIR, asset));
    const entry: StaticDocsAsset = { contentType, body };
    this.assetCache.set(asset, entry);

    return entry;
  }
}
