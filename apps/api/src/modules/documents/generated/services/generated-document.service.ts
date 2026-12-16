import { ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { GeneratedDocumentErrorCode, GeneratedDocumentTemplate, GeneratedPdfJob } from '@repo/schema/documents';
import { czechDate } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { DocumentService } from '../../../../core/documents/document.service.ts';
import { RateLimiter, type RequestLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import type { GeneratedPdfJobRow } from '../../../../repositories/documents/pdf-job/generated-pdf-job.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { effectiveBranding } from '../../../camps/camp-branding/services/camp-branding.service.ts';
import { GeneratedPdfJobService, type RenderedPdf } from '../../pdf-jobs/services/generated-pdf-job.service.ts';
import { BezinfekcnostDocument } from '../bezinfekcnost.document.tsx';
import { PosudekDocument } from '../posudek.document.tsx';

/**
 * Extract an optional trimmed non-empty string answer from plain form answers.
 * @param answers plain answers map
 * @param key standard field key
 */
function optionalTextAnswer(answers: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = answers[key];

  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
}

// On-demand pre-filled Posudek o zdravotní způsobilosti and Prohlášení o bezinfekčnosti, rendered asynchronously
// through the shared short-lived PDF job pipeline.
@Injectable()
export class GeneratedDocumentService implements OnModuleInit {
  private readonly limit: RequestLimit;

  constructor(
    private readonly pdfJobs: GeneratedPdfJobService,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly documents: DocumentService,
    private readonly audit: AuditService,
    private readonly unitOfWork: UnitOfWork,
    private readonly rateLimiter: RateLimiter,
    config: ConfigService<Env, true>,
  ) {
    this.limit = config.get('requestLimits', { infer: true }).guardianAction;
  }

  public onModuleInit(): void {
    this.pdfJobs.registerRenderer({
      kind: 'posudek',
      render: (job) => this.renderTemplate('posudek', job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'bezinfekcnost',
      render: (job) => this.renderTemplate('bezinfekcnost', job),
    });
  }

  /**
   * Enqueue a pre-filled Posudek or Bezinfekčnost PDF for a Registered Participant on behalf of an admin
   * (`Registrations: read` or `Health: read`, enforced by the route), audited.
   * @param actor the requesting admin or operator
   * @param participantId Participant id
   * @param template which document template to generate
   * @throws {NotFoundException} when the Participant is missing, Cancelled or Erased
   */
  public async requestForAdmin(
    actor: Actor,
    participantId: string,
    template: GeneratedDocumentTemplate,
  ): Promise<GeneratedPdfJob> {
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin requests a generated document here');
    }

    const participant = await this.registrations.getParticipantOrThrow(participantId);

    if (participant.status !== 'registered') {
      throw new NotFoundException();
    }

    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const job = await this.pdfJobs.enqueue({
      kind: template,
      campId: turnus.campId,
      turnusId: turnus.id,
      participantId: participant.id,
      requestedByActorKind: 'admin',
      requestedByActorId: actor.identity,
    });

    await this.audit.record(actor, {
      action: 'generated_document.request',
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: { template } },
    });

    return job;
  }

  /**
   * Enqueue a pre-filled Posudek or Bezinfekčnost PDF for a guardian's Registered child while the Camp's
   * `generatedDocuments` module is enabled, audited.
   * @param actor the signed-in guardian
   * @param registrationId Registration id
   * @param participantId Participant id
   * @param template which document template to generate
   * @throws {NotFoundException} when the Registration or Registered Participant is not the guardian's
   * @throws {ForbiddenException} generated_documents_disabled when the Camp's generatedDocuments module is off
   */
  public async requestForGuardian(
    actor: Actor,
    registrationId: string,
    participantId: string,
    template: GeneratedDocumentTemplate,
  ): Promise<GeneratedPdfJob> {
    if (actor.kind !== 'guardian') {
      throw new Error('Only a guardian requests a generated document here');
    }

    await this.rateLimiter.admit(this.limit, { ipAddress: actor.ipAddress, target: actor.identity });

    const registration = await this.registrations.getByGuardian(actor.identity, registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('generatedDocuments')) {
      const code: GeneratedDocumentErrorCode = 'generated_documents_disabled';

      throw new ForbiddenException({ code, message: 'Generated documents are not enabled for this Camp' });
    }

    const participant = (await this.registrations.listParticipants(registration.id)).find(
      (candidate) => candidate.id === participantId && candidate.status === 'registered',
    );

    if (participant === undefined) {
      throw new NotFoundException();
    }

    const job = await this.pdfJobs.enqueue({
      kind: template,
      campId: camp.id,
      turnusId: turnus.id,
      participantId: participant.id,
      requestedByActorKind: 'guardian',
      requestedByActorId: registration.id,
    });

    await this.audit.record(actor, {
      action: 'generated_document.request',
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: { template } },
    });

    return job;
  }

  /**
   * Render a Posudek or Bezinfekčnost PDF inside the background worker for the given job. Returns null if the
   * Participant was erased or cancelled before the job ran.
   * @param template template kind
   * @param job the pending PDF job row
   */
  private async renderTemplate(
    template: GeneratedDocumentTemplate,
    job: GeneratedPdfJobRow,
  ): Promise<RenderedPdf | null> {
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

    const guardians = await this.registrations.listGuardians(registration.id);
    const firstGuardian = guardians[0];
    const participantName = `${participant.firstName} ${participant.lastName}`.trim();
    const birthDate = participant.birthDate === null ? null : czechDate(participant.birthDate);
    const participantAddress = optionalTextAnswer(participant.answers, 'participantAddress');

    if (template === 'posudek') {
      const guardianName =
        firstGuardian === undefined ? null : `${firstGuardian.firstName} ${firstGuardian.lastName}`.trim() || null;
      const bytes = await this.documents.render(PosudekDocument, {
        participantName,
        birthDate,
        participantAddress,
        guardianName,
      });

      return {
        fileName: `posudek-${registration.variableSymbol}-${participant.position + 1}.pdf`,
        bytes,
      };
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      BezinfekcnostDocument,
      {
        campName: camp.name,
        turnusName: turnus.name,
        turnusDates: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        turnusPlace: turnus.place,
        participantName,
        birthDate,
        participantAddress,
      },
      branding,
    );

    return {
      fileName: `bezinfekcnost-${registration.variableSymbol}-${participant.position + 1}.pdf`,
      bytes,
    };
  }
}
