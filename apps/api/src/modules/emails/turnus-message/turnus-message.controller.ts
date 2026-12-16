import { Controller } from '@nestjs/common';

import {
  listTurnusMessagesEndpoint,
  previewTurnusMessageEndpoint,
  sendTestTurnusMessageEndpoint,
  sendTurnusMessageEndpoint,
} from '@repo/schema/emails';
import type { EndpointBody, EndpointParams, EndpointResponse } from '@repo/schema/shared';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { EndpointBody as Body, Endpoint, EndpointParams as Params } from '../../../core/http/endpoint.decorator.ts';
import { TurnusMessageService } from './services/turnus-message.service.ts';

@Access('admin')
@Controller()
export class TurnusMessageController {
  constructor(private readonly messages: TurnusMessageService) {}

  @Requires('registrations', 'read')
  @Endpoint(listTurnusMessagesEndpoint)
  public list(
    @Params(listTurnusMessagesEndpoint) { turnusId }: EndpointParams<typeof listTurnusMessagesEndpoint>,
  ): Promise<EndpointResponse<typeof listTurnusMessagesEndpoint>> {
    return this.messages.list(turnusId);
  }

  @Requires('registrations', 'write')
  @Endpoint(previewTurnusMessageEndpoint)
  public preview(
    @Params(previewTurnusMessageEndpoint) { turnusId }: EndpointParams<typeof previewTurnusMessageEndpoint>,
    @Body(previewTurnusMessageEndpoint) body: EndpointBody<typeof previewTurnusMessageEndpoint>,
  ): Promise<EndpointResponse<typeof previewTurnusMessageEndpoint>> {
    return this.messages.preview(turnusId, body);
  }

  @Requires('registrations', 'write')
  @Endpoint(sendTestTurnusMessageEndpoint)
  public sendTest(
    @RequestActor() actor: Actor,
    @Params(sendTestTurnusMessageEndpoint) { turnusId }: EndpointParams<typeof sendTestTurnusMessageEndpoint>,
    @Body(sendTestTurnusMessageEndpoint) body: EndpointBody<typeof sendTestTurnusMessageEndpoint>,
  ): Promise<void> {
    return this.messages.requestTest(actor, turnusId, body);
  }

  @Requires('registrations', 'write')
  @Endpoint(sendTurnusMessageEndpoint)
  public send(
    @RequestActor() actor: Actor,
    @Params(sendTurnusMessageEndpoint) { turnusId }: EndpointParams<typeof sendTurnusMessageEndpoint>,
    @Body(sendTurnusMessageEndpoint) body: EndpointBody<typeof sendTurnusMessageEndpoint>,
  ): Promise<EndpointResponse<typeof sendTurnusMessageEndpoint>> {
    return this.messages.send(actor, turnusId, body);
  }
}
