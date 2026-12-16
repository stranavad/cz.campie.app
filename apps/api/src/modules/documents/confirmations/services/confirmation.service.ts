import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type {
  AttendanceConfirmation,
  BulkIssueAttendanceConfirmationsBody,
  BulkIssueAttendanceConfirmationsResponse,
  ConfirmationDocumentKind,
  ConfirmationErrorCode,
  GeneratedPdfJob,
  TurnusAttendanceConfirmations,
  UpsertAttendanceConfirmationBody,
} from '@repo/schema/documents';
import { confirmationSharesOf } from '@repo/schema/pricing';
import { czechDate, czk, pragueDateOf } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { DocumentService } from '../../../../core/documents/document.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { RateLimiter, type RequestLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import type { AttendanceConfirmationEntity } from '../../../../repositories/documents/attendance-confirmation/attendance-confirmation.entity.ts';
import { AttendanceConfirmationRepository } from '../../../../repositories/documents/attendance-confirmation/attendance-confirmation.repository.ts';
import type { GeneratedPdfJobRow } from '../../../../repositories/documents/pdf-job/generated-pdf-job.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { InvoiceRequestRepository } from '../../../../repositories/registrations/invoice-request/invoice-request.repository.ts';
import { PriceAdjustmentRepository } from '../../../../repositories/registrations/price-adjustment/price-adjustment.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { effectiveBranding } from '../../../camps/camp-branding/services/camp-branding.service.ts';
import { CampEmailService } from '../../../camps/camp-email/services/camp-email.service.ts';
import { LedgerService } from '../../../registrations/ledger/services/ledger.service.ts';
import { GeneratedPdfJobService, type RenderedPdf } from '../../pdf-jobs/services/generated-pdf-job.service.ts';
import { AttendanceConfirmationDocument } from '../attendance-confirmation.document.tsx';
import { RegistrationConfirmationDocument } from '../registration-confirmation.document.tsx';
import { sendAttendanceConfirmationJob } from '../send-attendance-confirmation.job.ts';

/**
 * Audit-safe summary of an attendance confirmation: intentionally omits plaintext `note` so unencrypted
 * audit diffs never retain free-text remarks.
 * @param row the confirmation entity, or null
 */
function auditShape(row: AttendanceConfirmationEntity | null) {
  return row === null
    ? null
    : {
        fromDate: row.fromDate,
        toDate: row.toDate,
        amountCzk: row.amountCzk,
        hasNote: row.note !== null,
      };
}

function forbidden(code: ConfirmationErrorCode, message: string): ForbiddenException {
  return new ForbiddenException({ code, message });
}

// Confirmation documents (Potvrzení o přihlášení a platbě and admin-issued Potvrzení o účasti),
// rendered asynchronously through the shared PDF job pipeline and optionally emailed to guardians.
@Injectable()
export class ConfirmationService implements OnModuleInit {
  private readonly limit: RequestLimit;
  private readonly domain: string;
  private readonly scheme: string;

  constructor(
    private readonly pdfJobs: GeneratedPdfJobService,
    private readonly confirmations: AttendanceConfirmationRepository,
    private readonly registrations: RegistrationRepository,
    private readonly adjustments: PriceAdjustmentRepository,
    private readonly invoiceRequests: InvoiceRequestRepository,
    private readonly ledgers: LedgerService,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly campEmails: CampEmailService,
    private readonly organisations: OrganisationRepository,
    private readonly documents: DocumentService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    private readonly rateLimiter: RateLimiter,
    config: ConfigService<Env, true>,
  ) {
    this.limit = config.get('requestLimits', { infer: true }).guardianAction;
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
    this.scheme = config.get('APP_ENV', { infer: true }) === 'local' ? 'http' : 'https';
  }

  public onModuleInit(): void {
    this.pdfJobs.registerRenderer({
      kind: 'registration_confirmation',
      render: (job) => this.renderRegistrationConfirmation(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'attendance_confirmation',
      render: (job) => this.renderAttendanceConfirmation(job),
    });
  }

  /**
   * Issue or edit Potvrzení o účasti for a Registered Participant, audited targeting the Participant
   * without storing plaintext `note` in unencrypted audit diffs.
   * @param actor the admin or operator
   * @param participantId Participant id
   * @param body custom dates, optional amount (null omits it) and optional note
   * @throws {NotFoundException} when the Participant is missing or the Registration is erased
   * @throws {ForbiddenException} participant_cancelled when the Participant is Cancelled
   */
  public async upsert(
    actor: Actor,
    participantId: string,
    body: UpsertAttendanceConfirmationBody,
  ): Promise<AttendanceConfirmation> {
    const participant = await this.registrations.getParticipantOrThrow(participantId);
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    if (participant.status !== 'registered') {
      throw forbidden('participant_cancelled', 'Cancelled Participant cannot receive an attendance confirmation');
    }

    const before = await this.confirmations.getByParticipant(participantId);
    const saved = await this.confirmations.upsert({
      participantId,
      fromDate: body.fromDate,
      toDate: body.toDate,
      amountCzk: body.amountCzk,
      note: body.note,
      issuedByAdminId: actor.kind === 'admin' || actor.kind === 'operator' ? actor.identity : null,
      now: this.clock.now(),
    });

    await this.audit.record(actor, {
      action: 'attendance_confirmation.upsert',
      target: { type: 'participant', id: participantId },
      change: { before: auditShape(before), after: auditShape(saved) },
    });

    return saved.toDto();
  }

  /**
   * Revoke an issued Potvrzení o účasti so it is hidden from guardians again, audited.
   * @param actor the admin or operator
   * @param participantId Participant id
   * @throws {NotFoundException} when the Participant is missing, erased, or has no issued confirmation
   */
  public async remove(actor: Actor, participantId: string): Promise<void> {
    const participant = await this.registrations.getParticipantOrThrow(participantId);
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const removed = await this.confirmations.removeByParticipant(participantId);

    await this.audit.record(actor, {
      action: 'attendance_confirmation.delete',
      target: { type: 'participant', id: participantId },
      change: { before: auditShape(removed), after: null },
    });
  }

  /**
   * Enqueue background emails sending an issued Potvrzení o účasti PDF to both legal guardians, audited.
   * @param actor the admin or operator
   * @param participantId Participant id
   * @throws {NotFoundException} when the Participant is missing or the Registration is erased
   * @throws {ForbiddenException} participant_cancelled or attendance_confirmation_not_issued
   * @throws {ConflictException} attendance_confirmation_email_disabled when the Camp switched the email off
   */
  public async emailToGuardians(actor: Actor, participantId: string): Promise<void> {
    const participant = await this.registrations.getParticipantOrThrow(participantId);
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    if (participant.status !== 'registered') {
      throw forbidden('participant_cancelled', 'Cancelled Participant cannot receive an attendance confirmation');
    }

    const confirmation = await this.confirmations.getByParticipant(participantId);

    if (confirmation === null) {
      throw forbidden('attendance_confirmation_not_issued', 'Attendance confirmation has not been issued yet');
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);

    if (!(await this.campEmails.isEnabled(turnus.campId, 'attendance_confirmation'))) {
      const code: ConfirmationErrorCode = 'attendance_confirmation_email_disabled';

      throw new ConflictException({ code, message: 'The Camp switched the attendance confirmation email off' });
    }

    const guardians = await this.registrations.listGuardians(registration.id);

    guardians.forEach((_, index) => {
      this.jobs.enqueue(sendAttendanceConfirmationJob, { participantId, guardian: index + 1 });
    });

    await this.audit.record(actor, {
      action: 'attendance_confirmation.email',
      target: { type: 'participant', id: participantId },
    });
  }

  /**
   * Render and email Potvrzení o účasti to one legal guardian from the background worker.
   * @param participantId Participant id
   * @param guardianPosition 1-based guardian position
   */
  public async sendEmailToGuardian(participantId: string, guardianPosition: number): Promise<void> {
    const rendered = await this.renderAttendancePdfForParticipant(participantId);

    if (rendered === null) {
      return;
    }

    const participant = await this.registrations.getParticipant(participantId);

    if (participant === null || participant.status !== 'registered') {
      return;
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return;
    }

    const guardians = await this.registrations.listGuardians(registration.id);
    const guardian = guardians[guardianPosition - 1];

    if (guardian === undefined) {
      return;
    }

    const turnus = await this.turnusy.getById(registration.turnusId);

    if (turnus === null) {
      return;
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const participantName = `${participant.firstName} ${participant.lastName}`.trim();

    await this.campEmails.send(turnus.campId, 'attendance_confirmation', {
      to: [guardian.email],
      values: {
        deti: participantName,
        turnus: turnus.name,
      },
      actionHref: `${this.scheme}://${organisation.subdomain}.${this.domain}/portal`,
      rawAttachments: [
        {
          filename: rendered.fileName,
          contentType: 'application/pdf',
          content: rendered.bytes,
        },
      ],
    });
  }

  /**
   * List active Registered Participants of a Turnus with calculated Guardian shares and current Potvrzení o účasti
   * status for the admin bulk issuance view.
   * @param turnusId Turnus id
   */
  public async listForTurnus(turnusId: string): Promise<TurnusAttendanceConfirmations> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const activeRegistrations = (await this.registrations.listByTurnus(turnus.id)).filter(
      (registration) => registration.erasedAt === null,
    );
    const registrationIds = activeRegistrations.map(({ id }) => id);
    const allParticipants = await this.registrations.listParticipantsOf(registrationIds);
    const priceLinesByReg = await this.registrations.listPriceLinesOf(registrationIds);
    const adjustmentsByReg = await this.adjustments.sumOf(registrationIds);
    const invoicesByReg = await this.invoiceRequests.listByRegistrations(registrationIds);
    const balancesByReg = await this.ledgers.balancesOf(activeRegistrations);

    const participantsByReg = new Map<string, typeof allParticipants>();

    for (const participant of allParticipants) {
      const group = participantsByReg.get(participant.registrationId);

      if (group === undefined) {
        participantsByReg.set(participant.registrationId, [participant]);
      } else {
        group.push(participant);
      }
    }

    const registeredParticipants = allParticipants.filter(({ status }) => status === 'registered');
    const existingConfirmations = await this.confirmations.listByParticipants(
      registeredParticipants.map(({ id }) => id),
    );

    const items: TurnusAttendanceConfirmations['participants'] = [];

    for (const registration of activeRegistrations) {
      const group = participantsByReg.get(registration.id) ?? [];
      const adjustmentSum = adjustmentsByReg.get(registration.id) ?? 0;
      const invoice = invoicesByReg.get(registration.id) ?? null;
      const balance = balancesByReg.get(registration.id);
      const guardianPaidInFull = balance !== undefined && balance.guardian.balance <= 0;
      const shares = confirmationSharesOf({
        participants: group,
        lines: priceLinesByReg.get(registration.id) ?? [],
        adjustments: adjustmentSum === 0 ? [] : [{ amount: adjustmentSum }],
        invoiced: invoice?.amount ?? null,
      });

      for (const participant of group) {
        if (participant.status === 'registered') {
          items.push({
            participantId: participant.id,
            registrationId: registration.id,
            variableSymbol: registration.variableSymbol,
            firstName: participant.firstName,
            lastName: participant.lastName,
            calculatedGuardianShareCzk: shares.get(participant.position) ?? 0,
            guardianPaidInFull,
            invoicedAmountCzk: invoice?.amount ?? null,
            companyName: invoice?.companyName ?? null,
            confirmation: existingConfirmations.get(participant.id)?.toDto() ?? null,
          });
        }
      }
    }

    items.sort(
      (left, right) =>
        left.lastName.localeCompare(right.lastName, 'cs') || left.firstName.localeCompare(right.firstName, 'cs'),
    );

    return {
      turnus: {
        id: turnus.id,
        name: turnus.name,
        startDate: turnus.startDate,
        endDate: turnus.endDate,
      },
      participants: items,
    };
  }

  /**
   * Bulk-issue Potvrzení o účasti with full Turnus dates and calculated Guardian shares for every selected
   * active Registered Participant of a Turnus, skipping Cancelled and unselected ones, audited per Participant.
   * @param actor the admin or operator
   * @param turnusId Turnus id
   * @param body selected Participant ids
   */
  public async bulkIssue(
    actor: Actor,
    turnusId: string,
    body: BulkIssueAttendanceConfirmationsBody,
  ): Promise<BulkIssueAttendanceConfirmationsResponse> {
    const overview = await this.listForTurnus(turnusId);
    const selected = new Set(body.participantIds);
    const targets = overview.participants.filter(({ participantId }) => selected.has(participantId));
    const existing = await this.confirmations.listByParticipants(targets.map(({ participantId }) => participantId));
    const now = this.clock.now();
    const issuedByAdminId = actor.kind === 'admin' || actor.kind === 'operator' ? actor.identity : null;
    const savedConfirmations: AttendanceConfirmation[] = [];

    for (const target of targets) {
      const before = existing.get(target.participantId) ?? null;

      if (before !== null && !body.overwrite) {
        continue;
      }

      const fullyInvoiced =
        target.calculatedGuardianShareCzk === 0 && target.invoicedAmountCzk !== null && target.invoicedAmountCzk > 0;
      // Never certify a paid amount on bulk issuance when the guardian's share is not paid in full.
      const amountCzk = !target.guardianPaidInFull || fullyInvoiced ? null : target.calculatedGuardianShareCzk;
      const saved = await this.confirmations.upsert({
        participantId: target.participantId,
        fromDate: overview.turnus.startDate,
        toDate: overview.turnus.endDate,
        amountCzk,
        note: before?.note ?? null,
        issuedByAdminId,
        now,
      });

      await this.audit.record(actor, {
        action: 'attendance_confirmation.upsert',
        target: { type: 'participant', id: target.participantId },
        change: { before: auditShape(before), after: auditShape(saved) },
      });

      savedConfirmations.push(saved.toDto());
    }

    return {
      issued: savedConfirmations.length,
      confirmations: savedConfirmations,
    };
  }

  /**
   * Enqueue a short-lived async PDF job for Potvrzení o přihlášení or Potvrzení o účasti on behalf of an admin
   * (`Registrations: read`, enforced by the route), audited.
   * @param actor the requesting admin or operator
   * @param participantId Participant id
   * @param kind which confirmation PDF to generate
   * @throws {NotFoundException} when the Participant is missing or the Registration is erased
   * @throws {ForbiddenException} when Cancelled, unpaid, zero share or attendance confirmation is not issued
   */
  public async requestPdfForAdmin(
    actor: Actor,
    participantId: string,
    kind: ConfirmationDocumentKind,
  ): Promise<GeneratedPdfJob> {
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin requests a confirmation PDF here');
    }

    const participant = await this.registrations.getParticipantOrThrow(participantId);
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    if (participant.status !== 'registered') {
      throw forbidden('participant_cancelled', 'Confirmation PDFs are not available for Cancelled Participants');
    }

    if (kind === 'registration_confirmation') {
      await this.assertRegistrationConfirmationPaid(registration.id, participant.position);
    } else if ((await this.confirmations.getByParticipant(participant.id)) === null) {
      throw forbidden('attendance_confirmation_not_issued', 'Attendance confirmation has not been issued yet');
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const job = await this.pdfJobs.enqueue({
      kind,
      campId: turnus.campId,
      turnusId: turnus.id,
      participantId: participant.id,
      requestedByActorKind: 'admin',
      requestedByActorId: actor.identity,
    });

    await this.audit.record(actor, {
      action: 'generated_document.request',
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: { template: kind } },
    });

    return job;
  }

  /**
   * Enqueue a short-lived async PDF job for Potvrzení o přihlášení or Potvrzení o účasti for a guardian's
   * Registered child, audited.
   * @param actor the signed-in guardian
   * @param registrationId Registration id
   * @param participantId Participant id
   * @param kind which confirmation PDF to generate
   * @throws {NotFoundException} when the Registration or Participant is not the guardian's
   * @throws {ForbiddenException} when Cancelled, disabled, unpaid, 100% invoiced or not yet issued
   */
  public async requestPdfForGuardian(
    actor: Actor,
    registrationId: string,
    participantId: string,
    kind: ConfirmationDocumentKind,
  ): Promise<GeneratedPdfJob> {
    if (actor.kind !== 'guardian') {
      throw new Error('Only a guardian requests a confirmation PDF here');
    }

    await this.rateLimiter.admit(this.limit, { ipAddress: actor.ipAddress, target: actor.identity });

    const registration = await this.registrations.getByGuardian(actor.identity, registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    const participants = await this.registrations.listParticipants(registration.id);
    const participant = participants.find((candidate) => candidate.id === participantId);

    if (participant === undefined) {
      throw new NotFoundException();
    }

    if (participant.status !== 'registered') {
      throw forbidden('participant_cancelled', 'Confirmation PDFs are not available for Cancelled Participants');
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (kind === 'registration_confirmation') {
      if (!camp.modules.includes('generatedDocuments') || !camp.guardianRegistrationConfirmationEnabled) {
        throw forbidden(
          'registration_confirmation_disabled',
          'Self-service registration confirmation is disabled for this Camp',
        );
      }

      await this.assertRegistrationConfirmationPaid(registration.id, participant.position);
    } else if ((await this.confirmations.getByParticipant(participant.id)) === null) {
      throw forbidden('attendance_confirmation_not_issued', 'Attendance confirmation has not been issued yet');
    }

    const job = await this.pdfJobs.enqueue({
      kind,
      campId: camp.id,
      turnusId: turnus.id,
      participantId: participant.id,
      requestedByActorKind: 'guardian',
      requestedByActorId: registration.id,
    });

    await this.audit.record(actor, {
      action: 'generated_document.request',
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: { template: kind } },
    });

    return job;
  }

  /**
   * Verify that the guardian's own share for a Participant is positive and paid in full (regardless of whether
   * any company-invoiced share has been paid yet).
   * @param registrationId Registration id
   * @param participantPosition Participant position
   * @throws {ForbiddenException} registration_confirmation_zero_share or registration_confirmation_unpaid
   */
  private async assertRegistrationConfirmationPaid(registrationId: string, participantPosition: number): Promise<void> {
    const { ledger, participantShare } = await this.registrationShareDetails(registrationId, participantPosition);

    if (ledger.guardian.share <= 0 || participantShare <= 0) {
      throw forbidden(
        'registration_confirmation_zero_share',
        'Guardian share is 0 Kč; confirmation is covered by the company invoice',
      );
    }

    if (ledger.guardian.balance > 0) {
      throw forbidden('registration_confirmation_unpaid', 'Guardian share is not yet paid in full');
    }
  }

  /**
   * Load the ledger, Invoice request and calculated per-Participant Guardian share for one Registration.
   * @param registrationId Registration id
   * @param participantPosition Participant position
   */
  private async registrationShareDetails(registrationId: string, participantPosition: number) {
    const participants = await this.registrations.listParticipants(registrationId);
    const lines = await this.registrations.listPriceLines(registrationId);
    const ledger = await this.ledgers.get(registrationId);
    const invoiceRequest = await this.invoiceRequests.getByRegistration(registrationId);
    const shares = confirmationSharesOf({
      participants,
      lines,
      adjustments: ledger.adjustments,
      invoiced: invoiceRequest?.amount ?? null,
    });

    return {
      ledger,
      invoiceRequest,
      participantShare: shares.get(participantPosition) ?? 0,
    };
  }

  /**
   * Render Potvrzení o přihlášení a platbě inside the background worker. Returns null if the Participant was
   * cancelled, erased, or no longer meets the paid-share requirement.
   * @param job the pending PDF job row
   */
  private async renderRegistrationConfirmation(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.participantId === null) {
      return null;
    }

    const participant = await this.registrations.getParticipant(job.participantId);

    if (participant === null || participant.status !== 'registered') {
      return null;
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return null;
    }

    const turnus = await this.turnusy.getById(registration.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null) {
      return null;
    }

    if (
      job.requestedByActorKind === 'guardian' &&
      (!camp.modules.includes('generatedDocuments') || !camp.guardianRegistrationConfirmationEnabled)
    ) {
      return null;
    }

    const { ledger, invoiceRequest, participantShare } = await this.registrationShareDetails(
      registration.id,
      participant.position,
    );

    if (ledger.guardian.share <= 0 || participantShare <= 0 || ledger.guardian.balance > 0) {
      return null;
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const participantName = `${participant.firstName} ${participant.lastName}`.trim();
    const bytes = await this.documents.render(
      RegistrationConfirmationDocument,
      {
        campName: camp.name,
        turnusName: turnus.name,
        turnusDates: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        turnusPlace: turnus.place,
        participantName,
        birthDate: participant.birthDate === null ? null : czechDate(participant.birthDate),
        variableSymbol: registration.variableSymbol,
        guardianShareLabel: czk(participantShare),
        companyInvoice:
          invoiceRequest !== null && invoiceRequest.amount > 0
            ? {
                companyName: invoiceRequest.companyName,
                ico: invoiceRequest.ico,
                amountLabel: czk(invoiceRequest.amount),
              }
            : null,
        issuedAtLabel: czechDate(pragueDateOf(this.clock.now())),
      },
      branding,
    );

    return {
      fileName: `potvrzeni-prihlaseni-${registration.variableSymbol}-${participant.position + 1}.pdf`,
      bytes,
    };
  }

  /**
   * Render Potvrzení o účasti inside the background worker for a PDF job.
   * @param job the pending PDF job row
   */
  private async renderAttendanceConfirmation(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.participantId === null) {
      return null;
    }

    return this.renderAttendancePdfForParticipant(job.participantId);
  }

  /**
   * Render Potvrzení o účasti PDF bytes from the Participant's current `attendance_confirmations` row.
   * Returns null if the Participant was cancelled, erased, or the confirmation was revoked.
   * @param participantId Participant id
   */
  private async renderAttendancePdfForParticipant(participantId: string): Promise<RenderedPdf | null> {
    const participant = await this.registrations.getParticipant(participantId);

    if (participant === null || participant.status !== 'registered') {
      return null;
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return null;
    }

    const confirmation = await this.confirmations.getByParticipant(participant.id);

    if (confirmation === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(registration.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null) {
      return null;
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const participantName = `${participant.firstName} ${participant.lastName}`.trim();
    const fromDateLabel = czechDate(confirmation.fromDate);
    const toDateLabel = czechDate(confirmation.toDate);
    const bytes = await this.documents.render(
      AttendanceConfirmationDocument,
      {
        campName: camp.name,
        turnusName: turnus.name,
        turnusPlace: turnus.place,
        attendanceDates: `${fromDateLabel} - ${toDateLabel}`,
        fromDateLabel,
        toDateLabel,
        participantName,
        birthDate: participant.birthDate === null ? null : czechDate(participant.birthDate),
        amountLabel: confirmation.amountCzk === null ? null : czk(confirmation.amountCzk),
        note: confirmation.note,
        issuedAtLabel: czechDate(pragueDateOf(confirmation.issuedAt)),
      },
      branding,
    );

    return {
      fileName: `potvrzeni-ucasti-${registration.variableSymbol}-${participant.position + 1}.pdf`,
      bytes,
    };
  }
}
