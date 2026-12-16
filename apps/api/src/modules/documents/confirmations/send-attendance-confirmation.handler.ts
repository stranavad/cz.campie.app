import { Injectable } from '@nestjs/common';

import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { sendAttendanceConfirmationJob } from './send-attendance-confirmation.job.ts';
import { ConfirmationService } from './services/confirmation.service.ts';

@Injectable()
export class SendAttendanceConfirmationHandler extends JobHandler<typeof sendAttendanceConfirmationJob> {
  public readonly job = sendAttendanceConfirmationJob;

  constructor(private readonly confirmations: ConfirmationService) {
    super();
  }

  /**
   * Render and email Potvrzení o účasti to one legal guardian.
   * @param payload Participant id and 1-based guardian position
   */
  public handle(payload: JobPayload<typeof sendAttendanceConfirmationJob>): Promise<void> {
    return this.confirmations.sendEmailToGuardian(payload.participantId, payload.guardian);
  }
}
