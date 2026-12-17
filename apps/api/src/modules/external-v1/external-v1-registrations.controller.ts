import { Controller } from '@nestjs/common';

import {
  externalV1GetSubmittedPrihlaskyEndpoint,
  externalV1PreviewPriceEndpoint,
  externalV1SubmitRegistrationEndpoint,
  type ExternalV1CampSlugParams,
  type ExternalV1PreviewPriceBody,
  type ExternalV1PreviewPriceResponse,
  type ExternalV1SubmitRegistrationBody,
  type ExternalV1SubmittedPrihlaskyBody,
  type ExternalV1SubmittedPrihlaskyResponse,
  type ExternalV1SubmittedRegistration,
} from '@repo/schema/external-v1';

import { Access } from '../../core/access/access.decorator.ts';
import { RequestApiKey } from '../../core/access/request-actor.decorator.ts';
import type { ApiKeyScope } from '../../core/access/request-scope.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../core/http/endpoint.decorator.ts';
import { ExternalV1Service } from './services/external-v1.service.ts';

@Access('api-key')
@Controller()
export class ExternalV1RegistrationsController {
  constructor(private readonly externalV1: ExternalV1Service) {}

  @Endpoint(externalV1PreviewPriceEndpoint)
  public previewPrice(
    @EndpointParams(externalV1PreviewPriceEndpoint) { campSlug }: ExternalV1CampSlugParams,
    @EndpointBody(externalV1PreviewPriceEndpoint) body: ExternalV1PreviewPriceBody,
    @RequestApiKey() apiKey: ApiKeyScope,
  ): Promise<ExternalV1PreviewPriceResponse> {
    return this.externalV1.previewPrice(campSlug, body, apiKey);
  }

  @Endpoint(externalV1SubmitRegistrationEndpoint)
  public submitRegistration(
    @EndpointParams(externalV1SubmitRegistrationEndpoint) { campSlug }: ExternalV1CampSlugParams,
    @EndpointBody(externalV1SubmitRegistrationEndpoint) body: ExternalV1SubmitRegistrationBody,
    @RequestApiKey() apiKey: ApiKeyScope,
  ): Promise<ExternalV1SubmittedRegistration> {
    return this.externalV1.submitRegistration(campSlug, body, apiKey);
  }

  @Endpoint(externalV1GetSubmittedPrihlaskyEndpoint)
  public getSubmittedPrihlasky(
    @EndpointParams(externalV1GetSubmittedPrihlaskyEndpoint) { campSlug }: ExternalV1CampSlugParams,
    @EndpointBody(externalV1GetSubmittedPrihlaskyEndpoint) body: ExternalV1SubmittedPrihlaskyBody,
    @RequestApiKey() apiKey: ApiKeyScope,
  ): Promise<ExternalV1SubmittedPrihlaskyResponse> {
    return this.externalV1.getSubmittedPrihlasky(campSlug, body, apiKey);
  }
}
