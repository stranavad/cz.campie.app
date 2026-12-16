import { Injectable } from '@nestjs/common';

import { EmailService } from '../../../core/emails/email.service.ts';
import { JobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { TurnusCleanupService } from './services/turnus-cleanup.service.ts';
import { TurnusCleanupReminderEmail } from './turnus-cleanup-reminder.email.tsx';
import { turnusCleanupReminderJob } from './turnus-cleanup-reminder.job.ts';

// Emails one Owner when a Turnus passes its 6-month statutory retention date with data remaining.
@Injectable()
export class TurnusCleanupReminderHandler extends JobHandler<typeof turnusCleanupReminderJob> {
  public readonly job = turnusCleanupReminderJob;

  constructor(
    private readonly cleanup: TurnusCleanupService,
    private readonly emails: EmailService,
  ) {
    super();
  }

  public async handle(payload: JobPayload<typeof turnusCleanupReminderJob>): Promise<void> {
    const message = await this.cleanup.reminderMessage(payload);

    if (message === null) {
      return;
    }

    await this.emails.sendForPlatform(TurnusCleanupReminderEmail, message.props, { to: [message.to] });
  }
}
