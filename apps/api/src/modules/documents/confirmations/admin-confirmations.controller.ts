import { Controller } from '@nestjs/common';

import {
  bulkIssueAttendanceConfirmationsEndpoint,
  deleteAttendanceConfirmationEndpoint,
  emailAttendanceConfirmationEndpoint,
  listTurnusAttendanceConfirmationsEndpoint,
  requestAdminConfirmationPdfEndpoint,
  upsertAttendanceConfirmationEndpoint,
  type AdminConfirmationPdfParams,
  type AttendanceConfirmation,
  type BulkIssueAttendanceConfirmationsBody,
  type BulkIssueAttendanceConfirmationsResponse,
  type GeneratedPdfJob,
  type ParticipantConfirmationParams,
  type TurnusAttendanceConfirmations,
  type TurnusAttendanceConfirmationsParams,
  type UpsertAttendanceConfirmationBody,
} from '@repo/schema/documents';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { ConfirmationService } from './services/confirmation.service.ts';

@Access('admin')
@Controller()
export class AdminConfirmationsController {
  constructor(private readonly confirmations: ConfirmationService) {}

  @Requires('registrations', 'write')
  @Endpoint(upsertAttendanceConfirmationEndpoint)
  public upsert(
    @RequestActor() actor: Actor,
    @EndpointParams(upsertAttendanceConfirmationEndpoint) { participantId }: ParticipantConfirmationParams,
    @EndpointBody(upsertAttendanceConfirmationEndpoint) body: UpsertAttendanceConfirmationBody,
  ): Promise<AttendanceConfirmation> {
    return this.confirmations.upsert(actor, participantId, body);
  }

  @Requires('registrations', 'write')
  @Endpoint(deleteAttendanceConfirmationEndpoint)
  public remove(
    @RequestActor() actor: Actor,
    @EndpointParams(deleteAttendanceConfirmationEndpoint) { participantId }: ParticipantConfirmationParams,
  ): Promise<void> {
    return this.confirmations.remove(actor, participantId);
  }

  @Requires('registrations', 'write')
  @Endpoint(emailAttendanceConfirmationEndpoint)
  public email(
    @RequestActor() actor: Actor,
    @EndpointParams(emailAttendanceConfirmationEndpoint) { participantId }: ParticipantConfirmationParams,
  ): Promise<void> {
    return this.confirmations.emailToGuardians(actor, participantId);
  }

  @Requires('registrations', 'read')
  @Endpoint(listTurnusAttendanceConfirmationsEndpoint)
  public listTurnus(
    @EndpointParams(listTurnusAttendanceConfirmationsEndpoint) { turnusId }: TurnusAttendanceConfirmationsParams,
  ): Promise<TurnusAttendanceConfirmations> {
    return this.confirmations.listForTurnus(turnusId);
  }

  @Requires('registrations', 'write')
  @Endpoint(bulkIssueAttendanceConfirmationsEndpoint)
  public bulkIssue(
    @RequestActor() actor: Actor,
    @EndpointParams(bulkIssueAttendanceConfirmationsEndpoint) { turnusId }: TurnusAttendanceConfirmationsParams,
    @EndpointBody(bulkIssueAttendanceConfirmationsEndpoint) body: BulkIssueAttendanceConfirmationsBody,
  ): Promise<BulkIssueAttendanceConfirmationsResponse> {
    return this.confirmations.bulkIssue(actor, turnusId, body);
  }

  @Requires('registrations', 'read')
  @Endpoint(requestAdminConfirmationPdfEndpoint)
  public requestPdf(
    @RequestActor() actor: Actor,
    @EndpointParams(requestAdminConfirmationPdfEndpoint) { participantId, kind }: AdminConfirmationPdfParams,
  ): Promise<GeneratedPdfJob> {
    return this.confirmations.requestPdfForAdmin(actor, participantId, kind);
  }
}
