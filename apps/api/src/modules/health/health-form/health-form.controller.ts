import { Controller } from '@nestjs/common';

import type { CampParams } from '@repo/schema/camps';
import {
  getHealthFormEndpoint,
  publishHealthFormEndpoint,
  saveHealthFormDraftEndpoint,
  type HealthForm,
  type PublishHealthFormResponse,
  type SaveHealthFormDraftBody,
} from '@repo/schema/health';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { HealthFormService } from './services/health-form.service.ts';

@Access('admin')
@Controller()
export class HealthFormController {
  constructor(private readonly healthForms: HealthFormService) {}

  @Endpoint(getHealthFormEndpoint)
  @Requires('campSettings', 'read')
  public get(@EndpointParams(getHealthFormEndpoint) { campId }: CampParams): Promise<HealthForm> {
    return this.healthForms.get(campId);
  }

  @Endpoint(saveHealthFormDraftEndpoint)
  @Requires('campSettings', 'write')
  public saveDraft(
    @RequestActor() actor: Actor,
    @EndpointParams(saveHealthFormDraftEndpoint) { campId }: CampParams,
    @EndpointBody(saveHealthFormDraftEndpoint) body: SaveHealthFormDraftBody,
  ): Promise<HealthForm> {
    return this.healthForms.saveDraft(actor, campId, body);
  }

  @Endpoint(publishHealthFormEndpoint)
  @Requires('campSettings', 'write')
  public publish(
    @RequestActor() actor: Actor,
    @EndpointParams(publishHealthFormEndpoint) { campId }: CampParams,
  ): Promise<PublishHealthFormResponse> {
    return this.healthForms.publish(actor, campId);
  }
}
