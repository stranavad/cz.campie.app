import { Controller } from '@nestjs/common';

import { getGuardianPdfJobEndpoint, type GeneratedPdfJob, type GuardianPdfJobParams } from '@repo/schema/documents';

import { Access } from '../../../core/access/access.decorator.ts';
import { RequestGuardianEmail } from '../../../core/access/request-actor.decorator.ts';
import { Endpoint, EndpointParams } from '../../../core/http/endpoint.decorator.ts';
import { GeneratedPdfJobService } from './services/generated-pdf-job.service.ts';

@Access('guardian')
@Controller()
export class GuardianPdfJobsController {
  constructor(private readonly pdfJobs: GeneratedPdfJobService) {}

  @Endpoint(getGuardianPdfJobEndpoint)
  public get(
    @RequestGuardianEmail() email: string,
    @EndpointParams(getGuardianPdfJobEndpoint) { registrationId, jobId }: GuardianPdfJobParams,
  ): Promise<GeneratedPdfJob> {
    return this.pdfJobs.getForGuardian(email, registrationId, jobId);
  }
}
