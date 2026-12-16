import { Injectable } from '@nestjs/common';

import { EmailService } from '../../../core/emails/email.service.ts';
import { JobHandler, ManualUnitOfWorkJobHandler, type JobPayload } from '../../../core/jobs/job.ts';
import { OrganisationFullExportAlertEmail } from './full-export-alert.email.tsx';
import { buildOrganisationFullExportJob, sendFullExportAlertJob } from './full-export.jobs.ts';
import { OrganisationFullExportBuilderService } from './services/organisation-full-export-builder.service.ts';
import { OrganisationFullExportService } from './services/organisation-full-export.service.ts';

@Injectable()
export class SendFullExportAlertHandler extends JobHandler<typeof sendFullExportAlertJob> {
  public readonly job = sendFullExportAlertJob;

  constructor(
    private readonly fullExports: OrganisationFullExportService,
    private readonly emails: EmailService,
  ) {
    super();
  }

  public async handle(payload: JobPayload<typeof sendFullExportAlertJob>): Promise<void> {
    const notice = await this.fullExports.alertNotice(payload);

    if (notice === null) {
      return;
    }

    // Security alerts to Owners must never be silently suppressed even while an Organisation is suspended.
    await this.emails.sendForPlatform(OrganisationFullExportAlertEmail, notice.props, {
      to: [notice.to],
      ignoreSuspension: true,
    });
  }
}

@Injectable()
export class BuildOrganisationFullExportHandler extends ManualUnitOfWorkJobHandler<
  typeof buildOrganisationFullExportJob
> {
  public readonly job = buildOrganisationFullExportJob;

  constructor(private readonly builder: OrganisationFullExportBuilderService) {
    super();
  }

  public async handle(
    payload: JobPayload<typeof buildOrganisationFullExportJob>,
    organisationId: string,
  ): Promise<void> {
    await this.builder.build(organisationId, payload.exportId);
  }
}
