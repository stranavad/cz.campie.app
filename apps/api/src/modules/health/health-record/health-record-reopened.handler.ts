import { Injectable } from '@nestjs/common';

import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { sendHealthRecordReopenedJob } from './health-record-reopened.job.ts';
import { AdminHealthRecordService } from './services/admin-health-record.service.ts';

@Injectable()
export class SendHealthRecordReopenedHandler extends JobHandler<typeof sendHealthRecordReopenedJob> {
  public readonly job = sendHealthRecordReopenedJob;

  constructor(private readonly healthRecords: AdminHealthRecordService) {
    super();
  }

  public async handle({ participantId, guardian }: JobPayload<typeof sendHealthRecordReopenedJob>): Promise<void> {
    await this.healthRecords.sendReopenedEmail(participantId, guardian);
  }
}
