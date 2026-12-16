import { Controller } from '@nestjs/common';

import {
  getTurnusCleanupEndpoint,
  runTurnusCleanupEndpoint,
  type RunTurnusCleanupBody,
  type TurnusCleanupParams,
  type TurnusCleanupPreview,
} from '@repo/schema/camps';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { TurnusCleanupService } from './services/turnus-cleanup.service.ts';

@Access('admin')
@Requires('owner')
@Controller()
export class TurnusCleanupController {
  constructor(private readonly cleanup: TurnusCleanupService) {}

  @Endpoint(getTurnusCleanupEndpoint)
  public preview(
    @EndpointParams(getTurnusCleanupEndpoint) { turnusId }: TurnusCleanupParams,
  ): Promise<TurnusCleanupPreview> {
    return this.cleanup.preview(turnusId);
  }

  @Endpoint(runTurnusCleanupEndpoint)
  public run(
    @RequestActor() actor: Actor,
    @EndpointParams(runTurnusCleanupEndpoint) { turnusId }: TurnusCleanupParams,
    @EndpointBody(runTurnusCleanupEndpoint) body: RunTurnusCleanupBody,
  ): Promise<TurnusCleanupPreview> {
    return this.cleanup.run(actor, turnusId, body);
  }
}
