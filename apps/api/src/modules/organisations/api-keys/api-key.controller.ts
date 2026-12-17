import { Controller } from '@nestjs/common';

import {
  createApiKeyEndpoint,
  listApiKeysEndpoint,
  revokeApiKeyEndpoint,
  updateApiKeyEndpoint,
  type ApiKey,
  type ApiKeyParams,
  type CreateApiKeyBody,
  type CreatedApiKey,
  type UpdateApiKeyBody,
} from '@repo/schema/organisations';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor, RequestAdminId } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { ApiKeyService } from './services/api-key.service.ts';

@Access('admin')
@Requires('owner')
@Controller()
export class ApiKeyController {
  constructor(private readonly apiKeys: ApiKeyService) {}

  @Endpoint(listApiKeysEndpoint)
  public async list(): Promise<ApiKey[]> {
    return this.apiKeys.list();
  }

  @Endpoint(createApiKeyEndpoint)
  public async create(
    @RequestActor() actor: Actor,
    @RequestAdminId() adminId: string,
    @EndpointBody(createApiKeyEndpoint) body: CreateApiKeyBody,
  ): Promise<CreatedApiKey> {
    return this.apiKeys.create(actor, adminId, body);
  }

  @Endpoint(updateApiKeyEndpoint)
  public async update(
    @RequestActor() actor: Actor,
    @EndpointParams(updateApiKeyEndpoint) params: ApiKeyParams,
    @EndpointBody(updateApiKeyEndpoint) body: UpdateApiKeyBody,
  ): Promise<ApiKey> {
    return this.apiKeys.update(actor, params.apiKeyId, body);
  }

  @Endpoint(revokeApiKeyEndpoint)
  public async revoke(
    @RequestActor() actor: Actor,
    @EndpointParams(revokeApiKeyEndpoint) params: ApiKeyParams,
  ): Promise<ApiKey> {
    return this.apiKeys.revoke(actor, params.apiKeyId);
  }
}
