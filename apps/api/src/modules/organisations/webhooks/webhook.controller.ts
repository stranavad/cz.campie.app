import { Controller } from '@nestjs/common';

import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  listWebhookDeliveriesEndpoint,
  listWebhooksEndpoint,
  redeliverWebhookEndpoint,
  revokeWebhookPreviousSecretEndpoint,
  rotateWebhookSecretEndpoint,
  testWebhookEndpoint,
  updateWebhookEndpoint,
  type CreateWebhookBody,
  type ListWebhookDeliveriesQuery,
  type TestWebhookBody,
  type TestWebhookResponse,
  type UpdateWebhookBody,
  type Webhook,
  type WebhookDelivery,
  type WebhookDeliveryPage,
  type WebhookDeliveryParams,
  type WebhookParams,
  type WebhookWithSecret,
} from '@repo/schema/organisations';

import { Access, ManualUnitOfWork } from '../../../core/access/access.decorator.ts';
import { Requires, type MemberAccess } from '../../../core/access/permission.ts';
import {
  RequestActor,
  RequestAdminId,
  RequestMember,
  RequestOrganisationId,
} from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams, EndpointQuery } from '../../../core/http/endpoint.decorator.ts';
import { WebhookDeliveryService } from './services/webhook-delivery.service.ts';
import { WebhookService } from './services/webhook.service.ts';

@Access('admin')
@Controller()
export class WebhookController {
  constructor(
    private readonly webhooks: WebhookService,
    private readonly deliveries: WebhookDeliveryService,
  ) {}

  @Requires('webhooks', 'read')
  @Endpoint(listWebhooksEndpoint)
  public async list(): Promise<Webhook[]> {
    return this.webhooks.list();
  }

  @Requires('webhooks', 'write')
  @Endpoint(createWebhookEndpoint)
  public async create(
    @RequestActor() actor: Actor,
    @RequestAdminId() adminId: string,
    @RequestMember() member: MemberAccess,
    @EndpointBody(createWebhookEndpoint) body: CreateWebhookBody,
  ): Promise<WebhookWithSecret> {
    return this.webhooks.create(actor, adminId, member, body);
  }

  @Requires('webhooks', 'write')
  @Endpoint(updateWebhookEndpoint)
  public async update(
    @RequestActor() actor: Actor,
    @RequestAdminId() adminId: string,
    @RequestMember() member: MemberAccess,
    @EndpointParams(updateWebhookEndpoint) params: WebhookParams,
    @EndpointBody(updateWebhookEndpoint) body: UpdateWebhookBody,
  ): Promise<Webhook> {
    return this.webhooks.update(actor, adminId, member, params.webhookId, body);
  }

  @Requires('webhooks', 'write')
  @Endpoint(deleteWebhookEndpoint)
  public async remove(
    @RequestActor() actor: Actor,
    @EndpointParams(deleteWebhookEndpoint) params: WebhookParams,
  ): Promise<void> {
    await this.webhooks.remove(actor, params.webhookId);
  }

  @Requires('webhooks', 'write')
  @Endpoint(rotateWebhookSecretEndpoint)
  public async rotateSecret(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(rotateWebhookSecretEndpoint) params: WebhookParams,
  ): Promise<WebhookWithSecret> {
    return this.webhooks.rotateSecret(actor, member, params.webhookId);
  }

  @Requires('webhooks', 'write')
  @Endpoint(revokeWebhookPreviousSecretEndpoint)
  public async revokePreviousSecret(
    @RequestActor() actor: Actor,
    @RequestMember() member: MemberAccess,
    @EndpointParams(revokeWebhookPreviousSecretEndpoint) params: WebhookParams,
  ): Promise<Webhook> {
    return this.webhooks.revokePreviousSecret(actor, member, params.webhookId);
  }

  @Requires('webhooks', 'read')
  @Endpoint(listWebhookDeliveriesEndpoint)
  public async listDeliveries(
    @EndpointParams(listWebhookDeliveriesEndpoint) params: WebhookParams,
    @EndpointQuery(listWebhookDeliveriesEndpoint) query: ListWebhookDeliveriesQuery,
  ): Promise<WebhookDeliveryPage> {
    return this.webhooks.listDeliveries(params.webhookId, query);
  }

  @ManualUnitOfWork(true)
  @Requires('webhooks', 'write')
  @Endpoint(testWebhookEndpoint)
  public async test(
    @RequestOrganisationId() organisationId: string,
    @RequestActor() actor: Actor,
    @EndpointParams(testWebhookEndpoint) params: WebhookParams,
    @EndpointBody(testWebhookEndpoint) body: TestWebhookBody,
  ): Promise<TestWebhookResponse> {
    return this.deliveries.sendTest(organisationId, actor, params.webhookId, body);
  }

  @Requires('webhooks', 'write')
  @Endpoint(redeliverWebhookEndpoint)
  public async redeliver(
    @RequestActor() actor: Actor,
    @RequestAdminId() adminId: string,
    @RequestMember() member: MemberAccess,
    @EndpointParams(redeliverWebhookEndpoint) params: WebhookDeliveryParams,
  ): Promise<WebhookDelivery> {
    return this.deliveries.redeliver(actor, adminId, member, params.webhookId, params.deliveryId);
  }
}
