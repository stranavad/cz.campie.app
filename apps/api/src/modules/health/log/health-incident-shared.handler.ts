import { Injectable } from '@nestjs/common';

import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { sendHealthIncidentSharedJob } from './health-incident-shared.job.ts';
import { AdminHealthLogService } from './services/admin-health-log.service.ts';

@Injectable()
export class SendHealthIncidentSharedHandler extends JobHandler<typeof sendHealthIncidentSharedJob> {
  public readonly job = sendHealthIncidentSharedJob;

  constructor(private readonly healthLog: AdminHealthLogService) {
    super();
  }

  public async handle({ incidentId, guardianId }: JobPayload<typeof sendHealthIncidentSharedJob>): Promise<void> {
    await this.healthLog.sendIncidentSharedEmail(incidentId, guardianId);
  }
}
