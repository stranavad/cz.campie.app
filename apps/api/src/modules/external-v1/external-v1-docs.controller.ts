import { Controller, Get, Header, Param, Res } from '@nestjs/common';
import type { Response } from 'express';

import type { OpenApi31Document } from '@repo/schema/external-v1';

import { Access } from '../../core/access/access.decorator.ts';
import { ExternalV1DocsService } from './services/external-v1-docs.service.ts';

const DOCS_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

@Access('unscoped')
@Controller()
export class ExternalV1DocsController {
  constructor(private readonly docs: ExternalV1DocsService) {}

  @Get('/v1/openapi.json')
  @Header('Cache-Control', 'public, max-age=300')
  public getOpenApi(): OpenApi31Document {
    return this.docs.getOpenApiDocument();
  }

  @Get('/v1/docs')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  @Header('Content-Security-Policy', DOCS_CSP)
  public getDocs(): string {
    return this.docs.getSwaggerHtml();
  }

  @Get('/v1/docs/:asset')
  public async getDocsAsset(@Param('asset') asset: string, @Res() response: Response): Promise<void> {
    const file = await this.docs.getAsset(asset);

    response.set({
      'Content-Type': file.contentType,
      'Content-Length': String(file.body.length),
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    response.send(file.body);
  }
}
