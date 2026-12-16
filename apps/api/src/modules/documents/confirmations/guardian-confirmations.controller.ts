import { Controller } from '@nestjs/common';

import {
  requestGuardianConfirmationPdfEndpoint,
  type GeneratedPdfJob,
  type GuardianConfirmationPdfParams,
} from '@repo/schema/documents';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { ConfirmationService } from './services/confirmation.service.ts';

@Access('guardian')
@Controller()
export class GuardianConfirmationsController {
  constructor(private readonly confirmations: ConfirmationService) {}

  @Endpoint(requestGuardianConfirmationPdfEndpoint)
  public requestPdf(
    @RequestActor() actor: Actor,
    @EndpointParams(requestGuardianConfirmationPdfEndpoint)
    { registrationId, participantId, kind }: GuardianConfirmationPdfParams,
  ): Promise<GeneratedPdfJob> {
    return this.confirmations.requestPdfForGuardian(actor, registrationId, participantId, kind);
  }
}
