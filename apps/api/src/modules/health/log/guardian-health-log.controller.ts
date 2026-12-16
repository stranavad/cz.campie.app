import { Controller } from '@nestjs/common';

import {
  listGuardianHealthIncidentsEndpoint,
  type GuardianHealthIncident,
  type GuardianHealthIncidentsParams,
} from '@repo/schema/health';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequestGuardianEmail } from '../../../core/access/request-actor.decorator.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { GuardianHealthLogService } from './services/guardian-health-log.service.ts';

@Access('guardian')
@Controller()
export class GuardianHealthLogController {
  constructor(private readonly healthLog: GuardianHealthLogService) {}

  @Endpoint(listGuardianHealthIncidentsEndpoint)
  public list(
    @RequestGuardianEmail() email: string,
    @EndpointParams(listGuardianHealthIncidentsEndpoint) { registrationId }: GuardianHealthIncidentsParams,
  ): Promise<GuardianHealthIncident[]> {
    return this.healthLog.listSharedIncidents(email, registrationId);
  }
}
