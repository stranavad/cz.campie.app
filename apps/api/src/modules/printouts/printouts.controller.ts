import { Controller } from '@nestjs/common';

import type { GeneratedPdfJob } from '@repo/schema/documents';
import {
  getTurnusPrintoutsEndpoint,
  requestBezinfekcnostVedoucichPrintoutEndpoint,
  requestHealthLogPrintoutEndpoint,
  requestHealthSummaryMedicPrintoutEndpoint,
  requestHealthSummaryOddilyPrintoutEndpoint,
  requestKartaOddiluPrintoutEndpoint,
  requestMedicationSchedulePrintoutEndpoint,
  requestNastupniListinaEndpoint,
  requestNesouhlasyPrintoutEndpoint,
  requestOddilyOverviewPrintoutEndpoint,
  requestTickDepartureSlipPrintoutEndpoint,
  type ParticipantPrintoutParams,
  type RequestGroupedClinicalPrintoutBody,
  type RequestHealthLogPrintoutBody,
  type RequestNastupniListinaBody,
  type TurnusPrintouts,
  type TurnusPrintoutsParams,
} from '@repo/schema/printouts';

import { Access } from '../../core/access/access.decorator.ts';
import { Requires, RequiresAny, type MemberAccess } from '../../core/access/permission.ts';
import { RequestActor, RequestMember } from '../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../core/http/endpoint.decorator.ts';
import { ClinicalPrintoutsService } from './services/clinical-printouts.service.ts';
import { PrintoutsService } from './services/printouts.service.ts';

@Access('admin')
@Controller()
export class PrintoutsController {
  constructor(
    private readonly printouts: PrintoutsService,
    private readonly clinicalPrintouts: ClinicalPrintoutsService,
  ) {}

  @RequiresAny(['registrations', 'read'], ['oddily', 'read'], ['health', 'read'], ['vedouci', 'read'])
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

  @Requires('health', 'read')
  @Endpoint(requestHealthSummaryMedicPrintoutEndpoint)
  public requestHealthSummaryMedic(
    @RequestActor() actor: Actor,
    @EndpointParams(requestHealthSummaryMedicPrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
    @EndpointBody(requestHealthSummaryMedicPrintoutEndpoint) body: RequestGroupedClinicalPrintoutBody,
  ): Promise<GeneratedPdfJob> {
    return this.clinicalPrintouts.requestHealthSummaryMedic(actor, turnusId, body);
  }

  @Requires('health', 'read')
  @Endpoint(requestHealthSummaryOddilyPrintoutEndpoint)
  public requestHealthSummaryOddily(
    @RequestActor() actor: Actor,
    @EndpointParams(requestHealthSummaryOddilyPrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
  ): Promise<GeneratedPdfJob> {
    return this.clinicalPrintouts.requestHealthSummaryOddily(actor, turnusId);
  }

  @Requires('health', 'read')
  @Endpoint(requestMedicationSchedulePrintoutEndpoint)
  public requestMedicationSchedule(
    @RequestActor() actor: Actor,
    @EndpointParams(requestMedicationSchedulePrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
    @EndpointBody(requestMedicationSchedulePrintoutEndpoint) body: RequestGroupedClinicalPrintoutBody,
  ): Promise<GeneratedPdfJob> {
    return this.clinicalPrintouts.requestMedicationSchedule(actor, turnusId, body);
  }

  @Requires('health', 'read')
  @Endpoint(requestHealthLogPrintoutEndpoint)
  public requestHealthLog(
    @RequestActor() actor: Actor,
    @EndpointParams(requestHealthLogPrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
    @EndpointBody(requestHealthLogPrintoutEndpoint) body: RequestHealthLogPrintoutBody,
  ): Promise<GeneratedPdfJob> {
    return this.clinicalPrintouts.requestHealthLog(actor, turnusId, body);
  }

  @Requires('health', 'read')
  @Endpoint(requestTickDepartureSlipPrintoutEndpoint)
  public requestTickDepartureSlip(
    @RequestActor() actor: Actor,
    @EndpointParams(requestTickDepartureSlipPrintoutEndpoint) { participantId }: ParticipantPrintoutParams,
  ): Promise<GeneratedPdfJob> {
    return this.clinicalPrintouts.requestTickDepartureSlip(actor, participantId);
  }

  @RequiresAny(['health', 'read'], ['vedouci', 'read'])
  @Endpoint(requestBezinfekcnostVedoucichPrintoutEndpoint)
  public requestBezinfekcnostVedoucich(
    @RequestActor() actor: Actor,
    @EndpointParams(requestBezinfekcnostVedoucichPrintoutEndpoint) { turnusId }: TurnusPrintoutsParams,
  ): Promise<GeneratedPdfJob> {
    return this.printouts.requestBezinfekcnostVedoucich(actor, turnusId);
  }
}
