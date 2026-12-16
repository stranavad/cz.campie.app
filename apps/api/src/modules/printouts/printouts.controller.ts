import { Controller } from '@nestjs/common';

import type { GeneratedPdfJob } from '@repo/schema/documents';
import {
  getTurnusPrintoutsEndpoint,
  requestKartaOddiluPrintoutEndpoint,
  requestNastupniListinaEndpoint,
  requestNesouhlasyPrintoutEndpoint,
  requestOddilyOverviewPrintoutEndpoint,
  type RequestNastupniListinaBody,
  type TurnusPrintouts,
  type TurnusPrintoutsParams,
} from '@repo/schema/printouts';

import { Access } from '../../core/access/access.decorator.ts';
import { Requires, RequiresAny, type MemberAccess } from '../../core/access/permission.ts';
import { RequestActor, RequestMember } from '../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../core/http/endpoint.decorator.ts';
import { PrintoutsService } from './services/printouts.service.ts';

@Access('admin')
@Controller()
export class PrintoutsController {
  constructor(private readonly printouts: PrintoutsService) {}

  @RequiresAny(['registrations', 'read'], ['oddily', 'read'])
  @Endpoint(getTurnusPrintoutsEndpoint)
  public getForTurnus(
    @RequestMember() member: MemberAccess,
    @EndpointParams(getTurnusPrintoutsEndpoint) { turnusId }: TurnusPrintoutsParams,
  ): Promise<TurnusPrintouts> {
    return this.printouts.getForTurnus(member, turnusId);
  }

  @Requires('registrations', 'read')
  @Endpoint(requestNastupniListinaEndpoint)
  public requestNastupniListina(
    @RequestActor() actor: Actor,
    @EndpointParams(requestNastupniListinaEndpoint) { turnusId }: TurnusPrintoutsParams,
    @EndpointBody(requestNastupniListinaEndpoint) body: RequestNastupniListinaBody,
  ): Promise<GeneratedPdfJob> {
    return this.printouts.requestNastupniListina(actor, turnusId, body);
  }

  @RequiresAny(['registrations', 'read'], ['oddily', 'read'])
  @Endpoint(requestNesouhlasyPrintoutEndpoint)
  public requestNesouhlasy(
    @RequestActor() actor: Actor,
    @EndpointParams(requestNesouhlasyPrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
  ): Promise<GeneratedPdfJob> {
    return this.printouts.requestNesouhlasy(actor, turnusId);
  }

  @Requires('oddily', 'read')
  @Endpoint(requestOddilyOverviewPrintoutEndpoint)
  public requestOddilyOverview(
    @RequestActor() actor: Actor,
    @EndpointParams(requestOddilyOverviewPrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
  ): Promise<GeneratedPdfJob> {
    return this.printouts.requestOddilyOverview(actor, turnusId);
  }

  @Requires('oddily', 'read')
  @Endpoint(requestKartaOddiluPrintoutEndpoint)
  public requestKartaOddilu(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(requestKartaOddiluPrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
  ): Promise<GeneratedPdfJob> {
    return this.printouts.requestKartaOddilu(actor, member, turnusId);
  }
}
