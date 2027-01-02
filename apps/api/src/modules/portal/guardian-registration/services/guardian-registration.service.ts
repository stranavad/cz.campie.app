import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { GuardianPortal, GuardianRegistration } from '@repo/schema/portal';

import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { AttendanceConfirmationRepository } from '../../../../repositories/documents/attendance-confirmation/attendance-confirmation.repository.ts';
import { UndeliverableEmailRepository } from '../../../../repositories/emails/undeliverable-email/undeliverable-email.repository.ts';
import { HealthFormRepository } from '../../../../repositories/health/health-form/health-form.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { InvoiceRequestRepository } from '../../../../repositories/registrations/invoice-request/invoice-request.repository.ts';
import type { RegistrationEntity } from '../../../../repositories/registrations/registration/registration.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { campContactOf } from '../../../camps/camp/camp-contact.ts';
import { PrivacyNoticeService } from '../../../camps/privacy-notice/services/privacy-notice.service.ts';
import { InvoiceRequestService } from '../../../registrations/invoice-request/services/invoice-request.service.ts';
import { LedgerService } from '../../../registrations/ledger/services/ledger.service.ts';

// A guardian's Registrations in the portal. Access follows the guardian emails on each Registration at the
// time of the request, so removing an email takes access away at once.
@Injectable()
export class GuardianRegistrationService {
  private readonly technicalContact: string;

  constructor(
    private readonly undeliverable: UndeliverableEmailRepository,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly healthForms: HealthFormRepository,
    private readonly attendanceConfirmations: AttendanceConfirmationRepository,
    private readonly organisations: OrganisationRepository,
    private readonly ledgers: LedgerService,
    private readonly invoiceRequests: InvoiceRequestRepository,
    private readonly invoices: InvoiceRequestService,
    private readonly privacyNotices: PrivacyNoticeService,
    private readonly files: FileService,
    private readonly unitOfWork: UnitOfWork,
    config: ConfigService<Env, true>,
  ) {
    this.technicalContact = config.get('PLATFORM_SUPPORT_EMAIL', { infer: true });
  }

  /**
   * List the Registrations of the current Organisation that name a guardian, newest first, with the
   * guardian's name and whom to write about a technical problem.
   * @param email the signed-in guardian's email
   */
  public async list(email: string): Promise<GuardianPortal> {
    const registrations = await this.registrations.listByGuardian(email);
    const shown: GuardianRegistration[] = [];

    for (const registration of registrations) {
      shown.push(await this.show(registration, email));
    }

    const guardians = await this.registrations.listGuardiansOf(registrations.map(({ id }) => id));
    // The newest Registration naming the email as a guardian, not as an access email, spells the name.
    const guardian = registrations.flatMap(({ id }) => guardians.get(id) ?? []).find((named) => named.email === email);

    return {
      registrations: shown,
      guardian: guardian === undefined ? null : { firstName: guardian.firstName, lastName: guardian.lastName },
      technicalContact: this.technicalContact,
    };
  }

  /**
   * Get one Registration that names a guardian.
   * @param email the signed-in guardian's email
   * @param registrationId Registration id
   * @throws {NotFoundException} when no Registration of the Organisation with this id names the guardian
   */
  public async get(email: string, registrationId: string): Promise<GuardianRegistration> {
    const registration = await this.registrations.getByGuardian(email, registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    return this.show(registration, email);
  }

  /**
   * Show a Registration as the portal does: its Participants with their Přihláška links, its price, its
   * ledger and how to pay the rest.
   * @param registration the Registration
   * @param email the signed-in guardian's email
   */
  private async show(registration: RegistrationEntity, email: string): Promise<GuardianRegistration> {
    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const participants = await this.registrations.listParticipants(registration.id);
    const invoiceRequest = await this.invoiceRequests.getByRegistration(registration.id);
    const prihlasky = await this.files.links(
      participants.flatMap(({ prihlaskaFileId: id }) => (id === null ? [] : [id])),
    );
    const confirmations = await this.attendanceConfirmations.listByParticipants(participants.map(({ id }) => id));
    const ledger = await this.ledgers.get(registration.id);
    const guardians = await this.registrations.listGuardians(registration.id);
    const undeliverable = await this.undeliverable.listMarked(guardians.map(({ email: address }) => address));
    const isLegalGuardian = guardians.some((guardian) => guardian.email === email);

    const healthRecordActive =
      isLegalGuardian &&
      camp.modules.includes('healthRecord') &&
      (await this.healthForms.getLatestVersion(camp.id)) !== null;

    return {
      id: registration.id,
      variableSymbol: registration.variableSymbol,
      submittedAt: registration.submittedAt.toISOString(),
      camp: {
        id: camp.id,
        name: camp.name,
        ...campContactOf(camp, organisation),
        consents: camp.modules.includes('consents'),
        documents: camp.modules.includes('documents'),
        generatedDocuments: camp.modules.includes('generatedDocuments'),
        registrationConfirmationEnabled:
          camp.modules.includes('generatedDocuments') && camp.guardianRegistrationConfirmationEnabled,
        healthRecord: healthRecordActive,
        campHealthLog: isLegalGuardian && camp.modules.includes('campHealthLog'),
        invoiceRequests: camp.modules.includes('invoiceRequests'),
        campLetters: camp.modules.includes('campLetters'),
        privacyNoticePath: await this.privacyNotices.pathOf(camp),
      },
      turnus: {
        id: turnus.id,
        name: turnus.name,
        startDate: turnus.startDate,
        endDate: turnus.endDate,
        place: turnus.place,
      },
      participants: participants.map((participant) => ({
        id: participant.id,
        position: participant.position,
        firstName: participant.firstName,
        lastName: participant.lastName,
        status: participant.status,
        prihlaska: participant.prihlaskaFileId === null ? null : (prihlasky.get(participant.prihlaskaFileId) ?? null),
        attendanceConfirmation:
          participant.status === 'registered' ? (confirmations.get(participant.id)?.toGuardianDto() ?? null) : null,
      })),
      undeliverableEmails: [...undeliverable],
      priceLines: await this.registrations.listPriceLines(registration.id),
      adjustments: ledger.adjustments.map(({ amount }) => ({ amount })),
      // A payment's note is the camp's own record, not the guardian's.
      payments: ledger.payments.map(({ amount, paidOn }) => ({ amount, paidOn })),
      total: ledger.total,
      paid: ledger.paid,
      balance: ledger.balance,
      status: ledger.status,
      overdue: ledger.overdue,
      payment: await this.ledgers.paymentInstructionsOf(registration.id),
      invoiceRequest: invoiceRequest?.toDto() ?? null,
      invoiceFiles: await this.invoices.filesOf(invoiceRequest),
    };
  }
}
