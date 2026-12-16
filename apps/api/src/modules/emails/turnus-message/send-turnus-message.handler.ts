import { Injectable } from '@nestjs/common';

import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { sendTurnusMessageJob } from './send-turnus-message.job.ts';
import { TurnusMessageService } from './services/turnus-message.service.ts';

@Injectable()
export class SendTurnusMessageHandler extends JobHandler<typeof sendTurnusMessageJob> {
  public readonly job = sendTurnusMessageJob;

  constructor(private readonly messages: TurnusMessageService) {
    super();
  }

  public async handle({ messageId, registrationGuardianId }: JobPayload<typeof sendTurnusMessageJob>): Promise<void> {
    await this.messages.sendToGuardian(messageId, registrationGuardianId);
  }
}
