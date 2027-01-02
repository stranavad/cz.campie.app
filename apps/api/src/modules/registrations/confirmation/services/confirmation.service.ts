import { Injectable } from '@nestjs/common';
import { createElement } from 'react';

import { czechDate, czk } from '@repo/schema/shared';

import type { InlineImage } from '../../../../core/emails/email.service.ts';
import { PaymentBlock, QR_PLATBA_CONTENT_ID } from '../../../../core/emails/payment-block.email.tsx';
import { qrPlatbaPng } from '../../../../core/emails/qr-platba.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { CampEmailService } from '../../../camps/camp-email/services/camp-email.service.ts';
import { PrivacyNoticeService } from '../../../camps/privacy-notice/services/privacy-notice.service.ts';
import { LedgerService } from '../../ledger/services/ledger.service.ts';
import { sendConfirmationJob } from '../send-confirmation.job.ts';

// The registration confirmation each guardian gets: the Camp's wording, the platform's payment details
// with the QR platba, and the Přihlášky attached.
@Injectable()
export class ConfirmationService {
  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly campEmails: CampEmailService,
    private readonly privacyNotices: PrivacyNoticeService,
    private readonly ledgers: LedgerService,
    private readonly jobs: JobQueue,
  ) {}

  /**
   * Enqueue a Registration's confirmation, one job per guardian, so each message is sent once.
   * @param registrationId Registration id
   */
  public async enqueue(registrationId: string): Promise<void> {
    const guardians = await this.registrations.listGuardians(registrationId);

    guardians.forEach((_, index) => this.jobs.enqueue(sendConfirmationJob, { registrationId, guardian: index + 1 }));
  }

  /**
   * Send one guardian a Registration's confirmation, unless the Camp switched it off.
   * @param registrationId Registration id
   * @param guardian the guardian's position, 1 or 2
   */
  public async send(registrationId: string, guardian: number): Promise<void> {
    const registration = await this.registrations.getByIdOrThrow(registrationId);
    const recipient = (await this.registrations.listGuardians(registrationId))[guardian - 1];

    if (recipient === undefined) {
      return;
    }

    const participants = await this.registrations.listParticipants(registrationId);
    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const payment = await this.ledgers.transferInstructionsOf(registrationId);
    const inlineImages: InlineImage[] =
      payment.qrPlatba === null
        ? []
        : [
            {
              contentId: QR_PLATBA_CONTENT_ID,
              filename: 'qr-platba.png',
              contentType: 'image/png',
              content: await qrPlatbaPng(payment.qrPlatba),
            },
          ];

    await this.campEmails.send(camp.id, 'registration_confirmation', {
      values: {
        deti: participants.map(({ firstName, lastName }) => `${firstName} ${lastName}`).join(', '),
        turnus: turnus.name,
        castka: czk(payment.amount),
        splatnost: payment.dueDate === null ? '' : czechDate(payment.dueDate),
        variabilni_symbol: registration.variableSymbol,
      },
      to: [recipient.email],
      payment: createElement(PaymentBlock, { payment }),
      privacyNoticeHref: (await this.privacyNotices.isUsed(camp.id))
        ? await this.privacyNotices.urlOf(camp.id)
        : undefined,
      attachments: participants.flatMap(({ prihlaskaFileId }) => (prihlaskaFileId === null ? [] : [prihlaskaFileId])),
      inlineImages,
    });
  }
}
