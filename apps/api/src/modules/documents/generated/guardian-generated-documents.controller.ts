import { Controller } from '@nestjs/common';

import {
  requestGuardianGeneratedDocumentEndpoint,
  type GeneratedPdfJob,
  type GuardianGeneratedDocumentParams,
} from '@repo/schema/documents';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { GeneratedDocumentService } from './services/generated-document.service.ts';

@Access('guardian')
@Controller()
export class GuardianGeneratedDocumentsController {
  constructor(private readonly generated: GeneratedDocumentService) {}

  @Endpoint(requestGuardianGeneratedDocumentEndpoint)
  public request(
    @RequestActor() actor: Actor,
    @EndpointParams(requestGuardianGeneratedDocumentEndpoint)
    { registrationId, participantId, template }: GuardianGeneratedDocumentParams,
  ): Promise<GeneratedPdfJob> {
    return this.generated.requestForGuardian(actor, registrationId, participantId, template);
  }
}
