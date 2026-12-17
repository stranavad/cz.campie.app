import { Controller } from '@nestjs/common';

import {
  externalV1GetCardPaymentResultEndpoint,
  externalV1StartCardPaymentEndpoint,
  type ExternalV1CardPaymentResult,
  type ExternalV1CardPaymentResultParams,
  type ExternalV1StartCardPaymentBody,
  type ExternalV1StartedCardPayment,
} from '@repo/schema/external-v1';

import { Access } from '../../core/access/access.decorator.ts';
import { RequestApiKey } from '../../core/access/request-actor.decorator.ts';
import type { ApiKeyScope } from '../../core/access/request-scope.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../core/http/endpoint.decorator.ts';
import { ExternalV1Service } from './services/external-v1.service.ts';

@Access('api-key')
@Controller()
export class ExternalV1CardPaymentsController {
  constructor(private readonly externalV1: ExternalV1Service) {}

  @Endpoint(externalV1StartCardPaymentEndpoint)
  public startCardPayment(
    @EndpointBody(externalV1StartCardPaymentEndpoint) body: ExternalV1StartCardPaymentBody,
    @RequestApiKey() apiKey: ApiKeyScope,
  ): Promise<ExternalV1StartedCardPayment> {
    return this.externalV1.startCardPayment(body, apiKey);
  }

  @Endpoint(externalV1GetCardPaymentResultEndpoint)
  public getCardPaymentResult(
    @EndpointParams(externalV1GetCardPaymentResultEndpoint) { transactionId }: ExternalV1CardPaymentResultParams,
    @RequestApiKey() apiKey: ApiKeyScope,
  ): Promise<ExternalV1CardPaymentResult> {
    return this.externalV1.getCardPaymentResult(transactionId, apiKey);
  }
}
