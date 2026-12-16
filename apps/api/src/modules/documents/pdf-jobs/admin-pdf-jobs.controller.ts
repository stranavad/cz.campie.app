import { Controller } from '@nestjs/common';

import { getAdminPdfJobEndpoint, type AdminPdfJobParams, type GeneratedPdfJob } from '@repo/schema/documents';

import { Access } from '../../../core/access/access.decorator.ts';
import { Requires } from '../../../core/access/permission.ts';
import { RequestAdminId } from '../../../core/access/request-actor.decorator.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { GeneratedPdfJobService } from './services/generated-pdf-job.service.ts';

@Access('admin')
@Requires('member')
@Controller()
export class AdminPdfJobsController {
  constructor(private readonly pdfJobs: GeneratedPdfJobService) {}

  @Endpoint(getAdminPdfJobEndpoint)
  public get(
    @RequestAdminId() adminId: string,
    @EndpointParams(getAdminPdfJobEndpoint) { jobId }: AdminPdfJobParams,
  ): Promise<GeneratedPdfJob> {
    return this.pdfJobs.getForAdmin(adminId, jobId);
  }
}
