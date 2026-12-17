import { Injectable } from '@nestjs/common';

import { EmailService } from '../../../core/emails/email.service.ts';
import { JobHandler, ManualUnitOfWorkJobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { WebhookDeliveryService } from './services/webhook-delivery.service.ts';
import { WebhookService } from './services/webhook.service.ts';
import { WebhookAutoPausedEmail } from './webhook-auto-paused.email.tsx';
import { WebhookSensitiveEnabledEmail } from './webhook-sensitive-enabled.email.tsx';
import {
  deliverWebhookJob,
  sendWebhookAutoPausedAlertJob,
  sendWebhookSensitiveEnabledAlertJob,
} from './webhook.jobs.ts';

@Injectable()
export class SendWebhookSensitiveEnabledAlertHandler extends JobHandler<typeof sendWebhookSensitiveEnabledAlertJob> {
  public readonly job = sendWebhookSensitiveEnabledAlertJob;

  constructor(
    private readonly webhooks: WebhookService,
    private readonly emails: EmailService,
  ) {
    super();
  }

  public async handle(payload: JobPayload<typeof sendWebhookSensitiveEnabledAlertJob>): Promise<void> {
    const notice = await this.webhooks.sensitiveEnabledAlertNotice(payload);

    if (notice === null) {
      return;
    }

    // Security alerts to Owners must never be suppressed even while an Organisation is pending or suspended.
    await this.emails.sendForPlatform(WebhookSensitiveEnabledEmail, notice.props, {
      to: [notice.to],
      ignoreSuspension: true,
    });
  }
}

@Injectable()
export class SendWebhookAutoPausedAlertHandler extends JobHandler<typeof sendWebhookAutoPausedAlertJob> {
  public readonly job = sendWebhookAutoPausedAlertJob;

  constructor(
    private readonly deliveries: WebhookDeliveryService,
    private readonly emails: EmailService,
  ) {
    super();
  }

  public async handle(payload: JobPayload<typeof sendWebhookAutoPausedAlertJob>): Promise<void> {
    const notice = await this.deliveries.autoPausedAlertNotice(payload);

    if (notice === null) {
      return;
    }

    await this.emails.sendForPlatform(WebhookAutoPausedEmail, notice.props, {
      to: [notice.to],
      ignoreSuspension: true,
    });
  }
}

@Injectable()
export class DeliverWebhookHandler extends ManualUnitOfWorkJobHandler<typeof deliverWebhookJob> {
  public readonly job = deliverWebhookJob;

  constructor(private readonly deliveries: WebhookDeliveryService) {
    super();
  }

  public async handle(payload: JobPayload<typeof deliverWebhookJob>, organisationId: string): Promise<void> {
    await this.deliveries.deliver(organisationId, payload);
  }
}
