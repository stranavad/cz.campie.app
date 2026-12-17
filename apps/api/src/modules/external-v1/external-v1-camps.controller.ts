import { pipeline } from 'node:stream/promises';
import { Controller, Get, Logger, Param, Res } from '@nestjs/common';
import type { Response } from 'express';

import {
  EXTERNAL_V1_DECLARATION_FILE_PATH,
  externalV1DeclarationFileParamsSchema,
  externalV1GetCampEndpoint,
  externalV1GetRegistrationFormEndpoint,
  externalV1ListCampsEndpoint,
  externalV1ListTurnusyEndpoint,
  type ExternalV1Camp,
  type ExternalV1CampSlugParams,
  type ExternalV1CampSummary,
  type ExternalV1DeclarationFileParams,
  type ExternalV1RegistrationForm,
  type ExternalV1Turnus,
} from '@repo/schema/external-v1';

import { Access } from '../../core/access/access.decorator.ts';
import { Endpoint, EndpointParams } from '../../core/http/endpoint.decorator.ts';
import { ExternalV1Service } from './services/external-v1.service.ts';

@Access('api-key')
@Controller()
export class ExternalV1CampsController {
  private readonly logger = new Logger(ExternalV1CampsController.name);

  constructor(private readonly externalV1: ExternalV1Service) {}

  @Endpoint(externalV1ListCampsEndpoint)
  public listCamps(): Promise<ExternalV1CampSummary[]> {
    return this.externalV1.listCamps();
  }

  @Endpoint(externalV1GetCampEndpoint)
  public getCamp(
    @EndpointParams(externalV1GetCampEndpoint) { campSlug }: ExternalV1CampSlugParams,
  ): Promise<ExternalV1Camp> {
    return this.externalV1.getCamp(campSlug);
  }

  @Endpoint(externalV1ListTurnusyEndpoint)
  public listTurnusy(
    @EndpointParams(externalV1ListTurnusyEndpoint) { campSlug }: ExternalV1CampSlugParams,
  ): Promise<ExternalV1Turnus[]> {
    return this.externalV1.listTurnusy(campSlug);
  }

  @Endpoint(externalV1GetRegistrationFormEndpoint)
  public getRegistrationForm(
    @EndpointParams(externalV1GetRegistrationFormEndpoint) { campSlug }: ExternalV1CampSlugParams,
  ): Promise<ExternalV1RegistrationForm> {
    return this.externalV1.getRegistrationForm(campSlug);
  }

  @Get(EXTERNAL_V1_DECLARATION_FILE_PATH)
  public async streamDeclarationFile(
    @Param({ schema: externalV1DeclarationFileParamsSchema })
    { campSlug, declarationId }: ExternalV1DeclarationFileParams,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.externalV1.openDeclarationFile(campSlug, declarationId);

    response.set({
      'Content-Type': file.contentType,
      'Content-Length': String(file.size),
      'Content-Disposition': inlineDisposition(file.name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });

    try {
      await pipeline(file.content, response);
    } catch (error) {
      this.logger.warn(
        `Declaration file ${file.id} stream ended early: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

function inlineDisposition(name: string): string {
  const fallback = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
