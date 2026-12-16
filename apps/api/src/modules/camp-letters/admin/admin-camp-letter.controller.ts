import { Controller } from '@nestjs/common';

import {
  declineCampLetterEndpoint,
  getAdminTurnusCampLettersEndpoint,
  printCampLettersEndpoint,
  printCampLettersTestSheetEndpoint,
  restoreCampLetterEndpoint,
  type AdminCampLetter,
  type AdminCampLetterParams,
  type AdminCampLettersTestSheetParams,
  type AdminTurnusCampLetters,
  type AdminTurnusCampLettersParams,
  type AdminTurnusCampLettersQuery,
  type DeclineCampLetterBody,
  type PrintCampLettersBody,
} from '@repo/schema/camp-letters';
import type { GeneratedPdfJob } from '@repo/schema/documents';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams, EndpointQuery } from '../../../core/http/endpoint.decorator.ts';
import { AdminCampLetterService } from './services/admin-camp-letter.service.ts';

@Access('admin')
@Controller()
export class AdminCampLetterController {
  constructor(private readonly campLetters: AdminCampLetterService) {}

  @Requires('registrations', 'read')
  @Endpoint(getAdminTurnusCampLettersEndpoint)
  public listForTurnus(
    @EndpointParams(getAdminTurnusCampLettersEndpoint) { turnusId }: AdminTurnusCampLettersParams,
    @EndpointQuery(getAdminTurnusCampLettersEndpoint) { queue }: AdminTurnusCampLettersQuery,
  ): Promise<AdminTurnusCampLetters> {
    return this.campLetters.listForTurnus(turnusId, queue);
  }

  @Requires('registrations', 'read')
  @Endpoint(printCampLettersEndpoint)
  public requestPrintBatch(
    @RequestActor() actor: Actor,
    @EndpointParams(printCampLettersEndpoint) { turnusId }: AdminTurnusCampLettersParams,
    @EndpointBody(printCampLettersEndpoint) body: PrintCampLettersBody,
  ): Promise<GeneratedPdfJob> {
    return this.campLetters.requestPrintBatch(actor, turnusId, body);
  }

  @Requires('registrations', 'read')
  @Endpoint(printCampLettersTestSheetEndpoint)
  public requestTestSheet(
    @RequestActor() actor: Actor,
    @EndpointParams(printCampLettersTestSheetEndpoint) { campId }: AdminCampLettersTestSheetParams,
  ): Promise<GeneratedPdfJob> {
    return this.campLetters.requestTestSheet(actor, campId);
  }

  @Requires('registrations', 'write')
  @Endpoint(declineCampLetterEndpoint)
  public decline(
    @RequestActor() actor: Actor,
    @EndpointParams(declineCampLetterEndpoint) { id }: AdminCampLetterParams,
    @EndpointBody(declineCampLetterEndpoint) body: DeclineCampLetterBody,
  ): Promise<AdminCampLetter> {
    return this.campLetters.decline(actor, id, body);
  }

  @Requires('registrations', 'write')
  @Endpoint(restoreCampLetterEndpoint)
  public restore(
    @RequestActor() actor: Actor,
    @EndpointParams(restoreCampLetterEndpoint) { id }: AdminCampLetterParams,
  ): Promise<AdminCampLetter> {
    return this.campLetters.restore(actor, id);
  }
}
