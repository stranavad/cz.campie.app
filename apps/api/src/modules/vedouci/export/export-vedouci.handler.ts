import { Injectable } from '@nestjs/common';

import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { exportVedouciJob } from './export-vedouci.job.ts';
import { VedouciExportService } from './services/vedouci-export.service.ts';

@Injectable()
export class ExportVedouciHandler extends JobHandler<typeof exportVedouciJob> {
  public readonly job = exportVedouciJob;

  constructor(private readonly exports: VedouciExportService) {
    super();
  }

  public async handle({ exportId }: JobPayload<typeof exportVedouciJob>): Promise<void> {
    await this.exports.build(exportId);
  }
}
