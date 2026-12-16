import { Injectable } from '@nestjs/common';

import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { generatePdfJob } from './generate-pdf.job.ts';
import { GeneratedPdfJobService } from './services/generated-pdf-job.service.ts';

@Injectable()
export class GeneratePdfHandler extends JobHandler<typeof generatePdfJob> {
  public readonly job = generatePdfJob;

  constructor(private readonly pdfJobs: GeneratedPdfJobService) {
    super();
  }

  public async handle({ jobId }: JobPayload<typeof generatePdfJob>): Promise<void> {
    await this.pdfJobs.process(jobId);
  }
}
