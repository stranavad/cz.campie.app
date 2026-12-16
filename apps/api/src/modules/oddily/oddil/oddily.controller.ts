import { Controller } from '@nestjs/common';

import {
  assignParticipantToOddilEndpoint,
  assignVedouciToOddilEndpoint,
  createOddilEndpoint,
  deleteOddilEndpoint,
  getOddilyBoardEndpoint,
  reorderOddilyEndpoint,
  setParticipantFriendsEndpoint,
  updateOddilEndpoint,
  updateOddilNoteEndpoint,
  type AssignParticipantBody,
  type AssignParticipantResponse,
  type AssignVedouciBody,
  type AssignVedouciResponse,
  type CreateOddilBody,
  type Oddil,
  type OddilBoard,
  type OddilNote,
  type OddilParams,
  type OddilParticipantParams,
  type OddilTurnusParams,
  type OddilVedouciParams,
  type ReorderOddilyBody,
  type ReorderOddilyResponse,
  type SetParticipantFriendsBody,
  type SetParticipantFriendsResponse,
  type UpdateOddilBody,
  type UpdateOddilNoteBody,
} from '@repo/schema/oddily';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { OddilyService } from './services/oddily.service.ts';

@Access('admin')
@Controller()
export class OddilyController {
  constructor(private readonly oddily: OddilyService) {}

  @Endpoint(getOddilyBoardEndpoint)
  @Requires('oddily', 'read')
  public getBoard(@EndpointParams(getOddilyBoardEndpoint) { turnusId }: OddilTurnusParams): Promise<OddilBoard> {
    return this.oddily.getBoard(turnusId);
  }

  @Endpoint(createOddilEndpoint)
  @Requires('oddily', 'write')
  public create(
    @RequestActor() actor: Actor,
    @EndpointParams(createOddilEndpoint) { turnusId }: OddilTurnusParams,
    @EndpointBody(createOddilEndpoint) body: CreateOddilBody,
  ): Promise<Oddil> {
    return this.oddily.create(actor, turnusId, body);
  }

  // Registered before /:oddilId routes so static /reorder is never shadowed.
  @Endpoint(reorderOddilyEndpoint)
  @Requires('oddily', 'write')
  public reorder(
    @RequestActor() actor: Actor,
    @EndpointParams(reorderOddilyEndpoint) { turnusId }: OddilTurnusParams,
    @EndpointBody(reorderOddilyEndpoint) body: ReorderOddilyBody,
  ): Promise<ReorderOddilyResponse> {
    return this.oddily.reorder(actor, turnusId, body);
  }

  @Endpoint(updateOddilEndpoint)
  @Requires('oddily', 'write')
  public rename(
    @RequestActor() actor: Actor,
    @EndpointParams(updateOddilEndpoint) { turnusId, oddilId }: OddilParams,
    @EndpointBody(updateOddilEndpoint) body: UpdateOddilBody,
  ): Promise<Oddil> {
    return this.oddily.rename(actor, turnusId, oddilId, body);
  }

  @Endpoint(deleteOddilEndpoint)
  @Requires('oddily', 'write')
  public remove(
    @RequestActor() actor: Actor,
    @EndpointParams(deleteOddilEndpoint) { turnusId, oddilId }: OddilParams,
  ): Promise<void> {
    return this.oddily.remove(actor, turnusId, oddilId);
  }

  @Endpoint(assignParticipantToOddilEndpoint)
  @Requires('oddily', 'write')
  public assignParticipant(
    @RequestActor() actor: Actor,
    @EndpointParams(assignParticipantToOddilEndpoint) { turnusId, participantId }: OddilParticipantParams,
    @EndpointBody(assignParticipantToOddilEndpoint) body: AssignParticipantBody,
  ): Promise<AssignParticipantResponse> {
    return this.oddily.assignParticipant(actor, turnusId, participantId, body);
  }

  @Endpoint(setParticipantFriendsEndpoint)
  @Requires('oddily', 'write')
  public setFriends(
    @RequestActor() actor: Actor,
    @EndpointParams(setParticipantFriendsEndpoint) { turnusId, participantId }: OddilParticipantParams,
    @EndpointBody(setParticipantFriendsEndpoint) body: SetParticipantFriendsBody,
  ): Promise<SetParticipantFriendsResponse> {
    return this.oddily.setFriends(actor, turnusId, participantId, body);
  }

  @Endpoint(updateOddilNoteEndpoint)
  @Requires('oddily', 'write')
  public updateNote(
    @RequestActor() actor: Actor,
    @EndpointParams(updateOddilNoteEndpoint) { turnusId, participantId }: OddilParticipantParams,
    @EndpointBody(updateOddilNoteEndpoint) body: UpdateOddilNoteBody,
  ): Promise<OddilNote> {
    return this.oddily.updateNote(actor, turnusId, participantId, body);
  }

  @Endpoint(assignVedouciToOddilEndpoint)
  @Requires('oddily', 'write')
  public assignVedouci(
    @RequestActor() actor: Actor,
    @EndpointParams(assignVedouciToOddilEndpoint) { turnusId, vedouciId }: OddilVedouciParams,
    @EndpointBody(assignVedouciToOddilEndpoint) body: AssignVedouciBody,
  ): Promise<AssignVedouciResponse> {
    return this.oddily.assignVedouci(actor, turnusId, vedouciId, body);
  }
}
