import { Controller } from '@nestjs/common';

import {
  getOrganisationFullExportEndpoint,
  listOrganisationFullExportsEndpoint,
  startOrganisationFullExportEndpoint,
  type OrganisationFullExport,
  type OrganisationFullExportParams,
  type StartOrganisationFullExportBody,
} from '@repo/schema/organisations';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor, RequestAdminId } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { OrganisationFullExportService } from './services/organisation-full-export.service.ts';

@Access('admin')
@Requires('owner')
@Controller()
export class OrganisationFullExportController {
  constructor(private readonly fullExports: OrganisationFullExportService) {}

  @Endpoint(startOrganisationFullExportEndpoint)
  public start(
    @RequestActor() actor: Actor,
    @EndpointBody(startOrganisationFullExportEndpoint) body: StartOrganisationFullExportBody,
  ): Promise<OrganisationFullExport> {
    return this.fullExports.start(actor, body);
  }

  @Endpoint(listOrganisationFullExportsEndpoint)
  public list(@RequestAdminId() adminId: string): Promise<OrganisationFullExport[]> {
    return this.fullExports.list(adminId);
  }

  @Endpoint(getOrganisationFullExportEndpoint)
  public get(
    @RequestAdminId() adminId: string,
    @EndpointParams(getOrganisationFullExportEndpoint) { exportId }: OrganisationFullExportParams,
  ): Promise<OrganisationFullExport> {
    return this.fullExports.get(adminId, exportId);
  }
}
