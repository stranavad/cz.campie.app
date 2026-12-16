import { Controller } from '@nestjs/common';

import {
  requestAdminGeneratedDocumentEndpoint,
  type AdminGeneratedDocumentParams,
  type GeneratedPdfJob,
} from '@repo/schema/documents';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequiresAny } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { GeneratedDocumentService } from './services/generated-document.service.ts';

@Access('admin')
@RequiresAny(['registrations', 'read'], ['health', 'read'])
@Controller()
export class AdminGeneratedDocumentsController {
  constructor(private readonly generated: GeneratedDocumentService) {}

  @Endpoint(requestAdminGeneratedDocumentEndpoint)
  public request(
    @RequestActor() actor: Actor,
    @EndpointParams(requestAdminGeneratedDocumentEndpoint) { participantId, template }: AdminGeneratedDocumentParams,
  ): Promise<GeneratedPdfJob> {
    return this.generated.requestForAdmin(actor, participantId, template);
  }
}
