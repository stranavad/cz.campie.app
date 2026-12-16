import { Controller } from '@nestjs/common';

import {
  cancelHealthIncidentEndpoint,
  cancelParticipantTickEndpoint,
  correctHealthIncidentEndpoint,
  createHealthIncidentEndpoint,
  createParticipantTickEndpoint,
  listHealthIncidentRevisionsEndpoint,
  listTurnusHealthLogEndpoint,
  type HealthIncidentEntry,
  type HealthIncidentParams,
  type HealthIncidentRevision,
  type ListTurnusHealthLogQuery,
  type ParticipantTickEntry,
  type ParticipantTickParams,
  type TurnusHealthLog,
  type TurnusHealthLogParams,
} from '@repo/schema/health';
import type { EndpointBody } from '@repo/schema/shared';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import {
  Endpoint,
  EndpointParams,
  EndpointQuery,
  EndpointBody as ParsedBody,
} from '../../../core/http/endpoint.decorator.ts';
import { AdminHealthLogService } from './services/admin-health-log.service.ts';

@Access('admin')
@Controller()
export class AdminHealthLogController {
  constructor(private readonly healthLog: AdminHealthLogService) {}

  @Endpoint(listTurnusHealthLogEndpoint)
  @Requires('health', 'read')
  public listByTurnus(
    @RequestActor() actor: Actor,
    @EndpointParams(listTurnusHealthLogEndpoint) { turnusId }: TurnusHealthLogParams,
    @EndpointQuery(listTurnusHealthLogEndpoint) query: ListTurnusHealthLogQuery,
  ): Promise<TurnusHealthLog> {
    return this.healthLog.listByTurnus(actor, turnusId, query);
  }

  @Endpoint(listHealthIncidentRevisionsEndpoint)
  @Requires('health', 'read')
  public listIncidentRevisions(
    @RequestActor() actor: Actor,
    @EndpointParams(listHealthIncidentRevisionsEndpoint) { incidentId }: HealthIncidentParams,
  ): Promise<HealthIncidentRevision[]> {
    return this.healthLog.listIncidentRevisions(actor, incidentId);
  }

  @Endpoint(createHealthIncidentEndpoint)
  @Requires('health', 'write')
  public createIncident(
    @RequestActor() actor: Actor,
    @EndpointParams(createHealthIncidentEndpoint) { turnusId }: TurnusHealthLogParams,
    @ParsedBody(createHealthIncidentEndpoint) body: EndpointBody<typeof createHealthIncidentEndpoint>,
  ): Promise<HealthIncidentEntry> {
    return this.healthLog.createIncident(actor, turnusId, body);
  }

  @Endpoint(correctHealthIncidentEndpoint)
  @Requires('health', 'write')
  public correctIncident(
    @RequestActor() actor: Actor,
    @EndpointParams(correctHealthIncidentEndpoint) { incidentId }: HealthIncidentParams,
    @ParsedBody(correctHealthIncidentEndpoint) body: EndpointBody<typeof correctHealthIncidentEndpoint>,
  ): Promise<HealthIncidentEntry> {
    return this.healthLog.correctIncident(actor, incidentId, body);
  }

  @Endpoint(cancelHealthIncidentEndpoint)
  @Requires('health', 'write')
  public cancelIncident(
    @RequestActor() actor: Actor,
    @EndpointParams(cancelHealthIncidentEndpoint) { incidentId }: HealthIncidentParams,
    @ParsedBody(cancelHealthIncidentEndpoint) body: EndpointBody<typeof cancelHealthIncidentEndpoint>,
  ): Promise<HealthIncidentEntry> {
    return this.healthLog.cancelIncident(actor, incidentId, body);
  }

  @Endpoint(createParticipantTickEndpoint)
  @Requires('health', 'write')
  public createTick(
    @RequestActor() actor: Actor,
    @EndpointParams(createParticipantTickEndpoint) { turnusId }: TurnusHealthLogParams,
    @ParsedBody(createParticipantTickEndpoint) body: EndpointBody<typeof createParticipantTickEndpoint>,
  ): Promise<ParticipantTickEntry> {
    return this.healthLog.createTick(actor, turnusId, body);
  }

  @Endpoint(cancelParticipantTickEndpoint)
  @Requires('health', 'write')
  public cancelTick(
    @RequestActor() actor: Actor,
    @EndpointParams(cancelParticipantTickEndpoint) { tickId }: ParticipantTickParams,
    @ParsedBody(cancelParticipantTickEndpoint) body: EndpointBody<typeof cancelParticipantTickEndpoint>,
  ): Promise<ParticipantTickEntry> {
    return this.healthLog.cancelTick(actor, tickId, body);
  }
}
