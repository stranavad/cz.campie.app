import { Injectable } from '@nestjs/common';

import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { sendTestTurnusMessageJob } from './send-test-turnus-message.job.ts';
import { TurnusMessageService } from './services/turnus-message.service.ts';

@Injectable()
export class SendTestTurnusMessageHandler extends JobHandler<typeof sendTestTurnusMessageJob> {
  public readonly job = sendTestTurnusMessageJob;

  constructor(private readonly messages: TurnusMessageService) {
    super();
  }

  public async handle({ turnusId, adminId, sealedDraft }: JobPayload<typeof sendTestTurnusMessageJob>): Promise<void> {
    await this.messages.sendTest(turnusId, adminId, sealedDraft);
  }
}
