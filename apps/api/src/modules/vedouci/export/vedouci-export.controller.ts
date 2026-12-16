import { Controller } from '@nestjs/common';

import type { CampParams } from '@repo/schema/camps';
import {
  getVedouciExportEndpoint,
  startVedouciExportEndpoint,
  type StartVedouciExportBody,
  type VedouciExport,
  type VedouciExportParams,
} from '@repo/schema/vedouci';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestActor, RequestAdminId } from '../../../core/access/request-actor.decorator.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { Endpoint, EndpointBody, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { VedouciExportService } from './services/vedouci-export.service.ts';

@Access('admin')
@Requires('vedouci', 'read')
@Controller()
export class VedouciExportController {
  constructor(private readonly exports: VedouciExportService) {}

  @Endpoint(startVedouciExportEndpoint)
  public start(
    @RequestActor() actor: Actor,
    @EndpointParams(startVedouciExportEndpoint) { campId }: CampParams,
    @EndpointBody(startVedouciExportEndpoint) body: StartVedouciExportBody,
  ): Promise<VedouciExport> {
    return this.exports.start(actor, campId, body);
  }

  @Endpoint(getVedouciExportEndpoint)
  public get(
    @RequestAdminId() adminId: string,
    @EndpointParams(getVedouciExportEndpoint) { exportId }: VedouciExportParams,
  ): Promise<VedouciExport> {
    return this.exports.get(adminId, exportId);
  }
}
