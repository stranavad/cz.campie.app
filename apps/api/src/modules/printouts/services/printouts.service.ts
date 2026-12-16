import { BadRequestException, ForbiddenException, Injectable, type OnModuleInit } from '@nestjs/common';

import type { GeneratedPdfJob, TurnusPrintoutKind } from '@repo/schema/documents';
import type { FormDefinition } from '@repo/schema/form-engine';
import { ageOnStart, PARTICIPANT_GENDERS, type ParticipantGender } from '@repo/schema/oddily';
import {
  buildBezinfekcnostVedoucich,
  buildKartaOddilu,
  buildNastupniListina,
  buildNesouhlasyOverview,
  buildOddilyOverview,
  OWN_BOARDING_PLACE_ID,
  OWN_TRANSPORT_LABEL,
  UNSET_BOARDING_PLACE_ID,
  UNSET_TRANSPORT_LABEL,
  type NastupniChecklistColumn,
  type NastupniConfiguredPlace,
  type PrintoutBoardingPlace,
  type PrintoutErrorCode,
  type RequestNastupniListinaBody,
  type TurnusPrintouts,
} from '@repo/schema/printouts';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import { allows, type MemberAccess } from '../../../core/access/permission.ts';
import type { Actor } from '../../../core/audit/actor.ts';
import { AuditService } from '../../../core/audit/audit.service.ts';
import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { DocumentService } from '../../../core/documents/document.service.ts';
import { Clock } from '../../../core/ports/clock/clock.port.ts';
import { CampRepository } from '../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../repositories/camps/registration-form/registration-form.repository.ts';
import { TurnusRepository } from '../../../repositories/camps/turnus/turnus.repository.ts';
import { ConsentSignatureRepository } from '../../../repositories/consents/consent-signature/consent-signature.repository.ts';
import { ConsentRepository } from '../../../repositories/consents/consent/consent.repository.ts';
import { DocumentTypeRepository } from '../../../repositories/documents/document-type/document-type.repository.ts';
import type { GeneratedPdfJobRow } from '../../../repositories/documents/pdf-job/generated-pdf-job.repository.ts';
import { HealthFormRepository } from '../../../repositories/health/health-form/health-form.repository.ts';
import { OddilRepository } from '../../../repositories/oddily/oddil/oddil.repository.ts';
import { OrganisationRepository } from '../../../repositories/organisations/organisation/organisation.repository.ts';
import type { ParticipantEntity } from '../../../repositories/registrations/participant/participant.entity.ts';
import {
  RegistrationRepository,
  type GuardianFields,
} from '../../../repositories/registrations/registration/registration.repository.ts';
import { VedouciRepository } from '../../../repositories/vedouci/vedouci/vedouci.repository.ts';
import { effectiveBranding } from '../../camps/camp-branding/services/camp-branding.service.ts';
import { ConsentSignatureService } from '../../consents/signature/services/consent-signature.service.ts';
import {
  GeneratedPdfJobService,
  type RenderedPdf,
} from '../../documents/pdf-jobs/services/generated-pdf-job.service.ts';
import { ChecklistService } from '../../registrations/checklist/services/checklist.service.ts';
import { LedgerService } from '../../registrations/ledger/services/ledger.service.ts';
import { BezinfekcnostVedoucichDocument } from '../templates/bezinfekcnost-vedoucich.document.tsx';
import { KartaOddiluDocument } from '../templates/karta-oddilu.document.tsx';
import { NastupniListinaDocument } from '../templates/nastupni-listina.document.tsx';
import { NesouhlasyDocument } from '../templates/nesouhlasy.document.tsx';
import { OddilyOverviewDocument } from '../templates/oddily-overview.document.tsx';

const GENDERS: ReadonlySet<string> = new Set(PARTICIPANT_GENDERS);

function genderOf(value: unknown): ParticipantGender | null {
  return typeof value === 'string' && GENDERS.has(value) ? (value as ParticipantGender) : null;
}

function moduleDisabled(message: string): ForbiddenException {
  const code: PrintoutErrorCode = 'printout_module_disabled';

  return new ForbiddenException({ code, message });
}

function invalidBoardingPlace(message: string): BadRequestException {
  const code: PrintoutErrorCode = 'printout_boarding_place_invalid';

  return new BadRequestException({ code, message });
}

function extractTransportOptions(
  latest: FormDefinition | null,
  historical: readonly FormDefinition[],
): { transportEnabled: boolean; configuredPlaces: NastupniConfiguredPlace[] } {
  const ordered = latest === null ? historical : [latest, ...historical];
  const byId = new Map<string, string>();
  let transportEnabled = false;

  for (const definition of ordered) {
    const transport = definition.standard.find(({ key }) => key === 'transport');

    if (transport === undefined || transport.state === 'off') {
      continue;
    }

    transportEnabled = true;

    for (const option of transport.options ?? []) {
      if (!byId.has(option.id)) {
        byId.set(option.id, option.label);
      }
    }
  }

  return {
    transportEnabled,
    configuredPlaces: [...byId.entries()].map(([id, label]) => ({ id, label })),
  };
}

function primaryGuardianContact(guardians: readonly GuardianFields[] | undefined): {
  name: string;
  phone: string | null;
} {
  const first = guardians?.[0];
  const name = first === undefined ? '-' : `${first.firstName} ${first.lastName}`.trim() || '-';
  const phone = guardians?.map((guardian) => guardian.phone?.trim() ?? '').find((value) => value !== '') ?? null;

  return { name, phone };
}

function checklistItemKey(kind: string, key: string | null): string | null {
  if (kind === 'payment' || kind === 'health_record') {
    return kind;
  }

  if ((kind === 'consent' || kind === 'document') && key !== null) {
    return `${kind}:${key}`;
  }

  return null;
}

function safeFileSlug(name: string): string {
  const normalized = name
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '');

  return normalized === '' ? 'turnus' : normalized.slice(0, 48);
}

// Operational non-clinical Turnus printouts (Nástupní listina, Přehled nesouhlasů, Přehled oddílů and
// Karta oddílu), rendered asynchronously on the shared generated_pdf_jobs pipeline and stored encrypted
// through FileService with 1-hour expiry.
@Injectable()
export class PrintoutsService implements OnModuleInit {
  constructor(
    private readonly pdfJobs: GeneratedPdfJobService,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly forms: RegistrationFormRepository,
    private readonly registrations: RegistrationRepository,
    private readonly consents: ConsentRepository,
    private readonly signatures: ConsentSignatureRepository,
    private readonly documentTypes: DocumentTypeRepository,
    private readonly healthForms: HealthFormRepository,
    private readonly oddily: OddilRepository,
    private readonly vedouci: VedouciRepository,
    private readonly ledger: LedgerService,
    private readonly checklists: ChecklistService,
    private readonly consentSignatures: ConsentSignatureService,
    private readonly documents: DocumentService,
    private readonly audit: AuditService,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public onModuleInit(): void {
    this.pdfJobs.registerRenderer({
      kind: 'nastupni_listina',
      render: (job) => this.renderNastupniListina(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'nesouhlasy',
      render: (job) => this.renderNesouhlasy(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'oddily_overview',
      render: (job) => this.renderOddilyOverview(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'karta_oddilu',
      render: (job) => this.renderKartaOddilu(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'bezinfekcnost_vedoucich',
      render: (job) => this.renderBezinfekcnostVedoucich(job),
    });
  }

  /**
   * Load Turnus printout availability, enabled modules and (when permitted) boarding places for the Tisk screen.
   * @param member requesting admin's membership access
   * @param turnusId Turnus id
   */
  public async getForTurnus(member: MemberAccess, turnusId: string): Promise<TurnusPrintouts> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const canReadRegistrations = allows(member, { area: 'registrations', level: 'read' });
    const canReadOddily = allows(member, { area: 'oddily', level: 'read' });
    const canReadHealth = allows(member, { area: 'health', level: 'read' });
    const canReadVedouci = allows(member, { area: 'vedouci', level: 'read' });
    const hasConsents = camp.modules.includes('consents');
    const hasOddily = camp.modules.includes('oddily');
    const hasHealthRecord = camp.modules.includes('healthRecord');
    const hasCampHealthLog = camp.modules.includes('campHealthLog');
    const hasVedouci = camp.modules.includes('vedouci');

    const availableKinds: TurnusPrintoutKind[] = [];

    if (canReadRegistrations) {
      availableKinds.push('nastupni_listina');
    }

    if ((canReadRegistrations || canReadOddily) && hasConsents) {
      availableKinds.push('nesouhlasy');
    }

    if (canReadOddily && hasOddily) {
      availableKinds.push('oddily_overview', 'karta_oddilu');
    }

    if (canReadHealth) {
      availableKinds.push('health_summary_medic');

      if (hasOddily) {
        availableKinds.push('health_summary_oddily');
      }

      if (hasHealthRecord) {
        availableKinds.push('medication_schedule');
      }

      if (hasCampHealthLog) {
        availableKinds.push('health_log');
      }
    }

    if ((canReadHealth || canReadVedouci) && hasVedouci) {
      availableKinds.push('bezinfekcnost_vedoucich');
    }

    const oddilyCount =
      hasOddily && (canReadOddily || canReadHealth) ? (await this.oddily.listByTurnus(turnus.id)).length : 0;
    const vedouciCount =
      hasVedouci && (canReadHealth || canReadVedouci)
        ? (await this.vedouci.listTurnusVedouciSummary(turnus.id)).length
        : 0;

    let transportEnabled = false;
    let boardingPlaces: PrintoutBoardingPlace[] = [];

    if (canReadRegistrations) {
      const transport = await this.loadTurnusTransport(camp.id, turnus.id);

      transportEnabled = transport.transportEnabled;

      if (transport.transportEnabled) {
        boardingPlaces = [
          ...transport.configuredPlaces.map(({ id, label }) => ({ id, label })),
          { id: OWN_BOARDING_PLACE_ID, label: null },
          ...(transport.hasUnset ? [{ id: UNSET_BOARDING_PLACE_ID, label: null }] : []),
        ];
      }
    }

    return {
      turnusId: turnus.id,
      campName: camp.name,
      turnusName: turnus.name,
      startDate: turnus.startDate,
      endDate: turnus.endDate,
      modules: {
        consents: hasConsents,
        oddily: hasOddily,
        healthRecord: hasHealthRecord,
        campHealthLog: hasCampHealthLog,
        vedouci: hasVedouci,
      },
      oddilyCount,
      vedouciCount,
      transportEnabled,
      boardingPlaces,
      availableKinds,
      kartaOddiluIncludesGuardianPhones: canReadOddily && canReadRegistrations,
    };
  }

  /**
   * Enqueue an async Nástupní listina PDF job for a Turnus (optionally filtered to one boarding place), audited.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @param body optional boarding place filter
   * @throws {BadRequestException} printout_boarding_place_invalid when the requested boarding place is unknown
   */
  public async requestNastupniListina(
    actor: Actor,
    turnusId: string,
    body: RequestNastupniListinaBody,
  ): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const boardingPlaceId = body.boardingPlaceId ?? null;
    let boardingPlaceLabel: string | null = null;

    if (boardingPlaceId !== null) {
      const transport = await this.loadTurnusTransport(camp.id, turnus.id);

      if (!transport.transportEnabled) {
        throw invalidBoardingPlace('Transport is not enabled for this Camp');
      }

      if (boardingPlaceId === OWN_BOARDING_PLACE_ID) {
        boardingPlaceLabel = OWN_TRANSPORT_LABEL;
      } else if (boardingPlaceId === UNSET_BOARDING_PLACE_ID) {
        boardingPlaceLabel = UNSET_TRANSPORT_LABEL;
      } else {
        const match = transport.configuredPlaces.find(({ id }) => id === boardingPlaceId);

        if (match === undefined) {
          throw invalidBoardingPlace('Unknown boarding place for this Camp');
        }

        boardingPlaceLabel = match.label;
      }
    }

    const job = await this.pdfJobs.enqueue({
      kind: 'nastupni_listina',
      campId: camp.id,
      turnusId: turnus.id,
      params: boardingPlaceId === null ? {} : { boardingPlaceId },
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: {
        before: null,
        after:
          boardingPlaceLabel === null
            ? { kind: 'nastupni_listina' }
            : { kind: 'nastupni_listina', boardingPlace: boardingPlaceLabel },
      },
    });

    return job;
  }

  /**
   * Enqueue an async Přehled nesouhlasů PDF job for a Turnus while the Camp's Consents module is on, audited.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @throws {ForbiddenException} printout_module_disabled when the Camp's consents module is off
   */
  public async requestNesouhlasy(actor: Actor, turnusId: string): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('consents')) {
      throw moduleDisabled('Consents module is disabled for this Camp');
    }

    const job = await this.pdfJobs.enqueue({
      kind: 'nesouhlasy',
      campId: camp.id,
      turnusId: turnus.id,
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'nesouhlasy' } },
    });

    return job;
  }

  /**
   * Enqueue an async Přehled oddílů PDF job for a Turnus while the Camp's Oddíly module is on, audited.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @throws {ForbiddenException} printout_module_disabled when the Camp's oddily module is off
   */
  public async requestOddilyOverview(actor: Actor, turnusId: string): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('oddily')) {
      throw moduleDisabled('Oddíly module is disabled for this Camp');
    }

    const job = await this.pdfJobs.enqueue({
      kind: 'oddily_overview',
      campId: camp.id,
      turnusId: turnus.id,
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'oddily_overview' } },
    });

    return job;
  }

  /**
   * Enqueue an async Karta oddílu PDF job for a Turnus while the Camp's Oddíly module is on, including Guardian
   * phones strictly when the requesting admin also holds Registrations read, audited.
   * @param actor requesting admin or operator
   * @param member requesting admin's membership access
   * @param turnusId Turnus id
   * @throws {ForbiddenException} printout_module_disabled when the Camp's oddily module is off
   */
  public async requestKartaOddilu(actor: Actor, member: MemberAccess, turnusId: string): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('oddily')) {
      throw moduleDisabled('Oddíly module is disabled for this Camp');
    }

    const includeGuardianPhones = allows(member, { area: 'registrations', level: 'read' });
    const job = await this.pdfJobs.enqueue({
      kind: 'karta_oddilu',
      campId: camp.id,
      turnusId: turnus.id,
      params: { includeGuardianPhones },
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'karta_oddilu', includeGuardianPhones } },
    });

    return job;
  }

  /**
   * Enqueue an async Bezinfekčnost vedoucích PDF job for a Turnus while the Camp's Vedoucí module is on,
   * accessible to Health: read or Vedoucí: read, audited.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @throws {ForbiddenException} printout_module_disabled when the Camp's vedouci module is off
   */
  public async requestBezinfekcnostVedoucich(actor: Actor, turnusId: string): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('vedouci')) {
      throw moduleDisabled('Vedoucí module is disabled for this Camp');
    }

    const job = await this.pdfJobs.enqueue({
      kind: 'bezinfekcnost_vedoucich',
      campId: camp.id,
      turnusId: turnus.id,
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'bezinfekcnost_vedoucich' } },
    });

    return job;
  }

  /**
   * Render Nástupní listina PDF inside the background worker for the given job.
   * @param job the pending PDF job row
   */
  private async renderNastupniListina(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null) {
      return null;
    }

    const allRegistrations = await this.registrations.listByTurnus(turnus.id);
    const liveRegistrations = allRegistrations.filter(({ erasedAt }) => erasedAt === null);
    const registrationIds = liveRegistrations.map(({ id }) => id);
    const registrationById = new Map(liveRegistrations.map((registration) => [registration.id, registration]));
    const allParticipants = await this.registrations.listParticipantsOf(registrationIds);
    const activeParticipants = allParticipants.filter(({ status }) => status === 'registered');
    const activeIds = activeParticipants.map(({ id }) => id);
    const guardiansByReg = await this.registrations.listGuardiansOf(registrationIds);
    const balances = await this.ledger.balancesOf(liveRegistrations);
    const versions = new Map(
      (
        await this.forms.listVersionsByIds([...new Set(liveRegistrations.map(({ formVersionId }) => formVersionId))])
      ).map((version) => [version.id, version]),
    );
    const latest = await this.forms.getLatestVersion(camp.id);
    const checklistsByParticipant = new Map(
      (
        await this.checklists.ofLoaded({
          turnus,
          registrations: liveRegistrations,
          participants: activeParticipants,
          balances,
          versions,
          latest,
        })
      ).map(({ participantId, items }) => [participantId, items]),
    );

    const columns = await this.buildChecklistColumns(camp.id, camp.modules);
    const showOddil = camp.modules.includes('oddily');
    const oddilById = showOddil
      ? new Map((await this.oddily.listByTurnus(turnus.id)).map((oddil) => [oddil.id, oddil.name]))
      : new Map<string, string>();
    const oddilAssignments = showOddil ? await this.oddily.listAssignmentsOf(activeIds) : new Map<string, string>();

    const { transportEnabled, configuredPlaces } = extractTransportOptions(
      latest?.definition ?? null,
      [...versions.values()].map(({ definition }) => definition),
    );
    const boardingPlaceId =
      typeof job.params.boardingPlaceId === 'string' && job.params.boardingPlaceId.trim() !== ''
        ? job.params.boardingPlaceId.trim()
        : null;

    const model = buildNastupniListina({
      transportEnabled,
      configuredPlaces,
      boardingPlaceId: transportEnabled ? boardingPlaceId : null,
      columns,
      participants: activeParticipants.map((participant) => {
        const registration = registrationById.get(participant.registrationId);
        const contact = primaryGuardianContact(guardiansByReg.get(participant.registrationId));
        const items = checklistsByParticipant.get(participant.id) ?? [];
        const checklistDone: Record<string, boolean> = {};

        for (const item of items) {
          const mappedKey = checklistItemKey(item.kind, item.key);

          if (mappedKey !== null) {
            checklistDone[mappedKey] = item.done;
          }
        }

        const transportAnswer = registration?.answers.transport;
        const assignedOddilId = showOddil ? oddilAssignments.get(participant.id) : undefined;

        return {
          id: participant.id,
          firstName: participant.firstName,
          lastName: participant.lastName,
          oddilName: assignedOddilId === undefined ? null : (oddilById.get(assignedOddilId) ?? null),
          guardianName: contact.name,
          guardianPhone: contact.phone,
          boardingPlaceId:
            typeof transportAnswer === 'string' && transportAnswer.trim() !== '' ? transportAnswer : null,
          checklistDone,
        };
      }),
    });

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      NastupniListinaDocument,
      {
        turnusName: turnus.name,
        generatedAtLabel: czechDateTime(this.clock.now()),
        showOddil,
        model,
      },
      branding,
    );

    return {
      fileName: `nastupni-listina-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render Přehled nesouhlasů PDF inside the background worker for the given job.
   * @param job the pending PDF job row
   */
  private async renderNesouhlasy(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null || !camp.modules.includes('consents')) {
      return null;
    }

    const { active } = await this.loadActiveParticipants(turnus.id);
    const activeIds = active.map(({ id }) => id);
    const campConsents = await this.consents.listByCamp(camp.id);
    const allVersions = await this.consents.listVersionsOf(campConsents.map(({ id }) => id));
    const versionsById = new Map(allVersions.map((version) => [version.id, version]));
    const newestVersionByConsent = new Map<string, (typeof allVersions)[number]>();

    // Versions are ordered newest first within each Consent.
    for (const version of allVersions) {
      if (!newestVersionByConsent.has(version.consentId)) {
        newestVersionByConsent.set(version.consentId, version);
      }
    }

    const activeConsents = campConsents.flatMap((consent) => {
      const newest = newestVersionByConsent.get(consent.id);

      return newest === undefined
        ? []
        : [
            {
              id: consent.id,
              title: newest.title,
              itemOrder: newest.items.filter(({ kind }) => kind === 'yes_no').map(({ id }) => id),
              itemLabels: Object.fromEntries(newest.items.map(({ id, text }) => [id, text])),
            },
          ];
    });

    const newestSignatures = await this.signatures.listNewestOf(activeIds);
    const withdrawnAtBySignature = await this.signatures.withdrawnAtOf(newestSignatures.map(({ id }) => id));
    const showOddil = camp.modules.includes('oddily');
    const oddilById = showOddil
      ? new Map((await this.oddily.listByTurnus(turnus.id)).map((oddil) => [oddil.id, oddil.name]))
      : new Map<string, string>();
    const oddilAssignments = showOddil ? await this.oddily.listAssignmentsOf(activeIds) : new Map<string, string>();

    const states = newestSignatures.map((signature) => {
      const withdrawnAt = withdrawnAtBySignature.get(signature.id);

      if (withdrawnAt !== undefined) {
        return {
          participantId: signature.participantId,
          consentId: signature.consentId,
          state: 'withdrawn' as const,
          withdrawnAt: withdrawnAt.toISOString(),
          declinedItems: [],
        };
      }

      const signedVersion = versionsById.get(signature.consentVersionId);
      const declinedItems = (signedVersion?.items ?? [])
        .filter(({ id, kind }) => kind === 'yes_no' && signature.answers[id] === false)
        .map(({ id, text }) => ({ itemId: id, text }));

      return {
        participantId: signature.participantId,
        consentId: signature.consentId,
        state: 'signed' as const,
        withdrawnAt: null,
        declinedItems,
      };
    });

    const model = buildNesouhlasyOverview({
      consents: activeConsents,
      participants: active.map((participant) => {
        const assignedOddilId = showOddil ? oddilAssignments.get(participant.id) : undefined;

        return {
          id: participant.id,
          firstName: participant.firstName,
          lastName: participant.lastName,
          oddilName: assignedOddilId === undefined ? null : (oddilById.get(assignedOddilId) ?? null),
        };
      }),
      states,
    });

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      NesouhlasyDocument,
      {
        turnusName: turnus.name,
        generatedAtLabel: czechDateTime(this.clock.now()),
        showOddil,
        model,
      },
      branding,
    );

    return {
      fileName: `prehled-nesouhlasu-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render Přehled oddílů PDF inside the background worker for the given job.
   * @param job the pending PDF job row
   */
  private async renderOddilyOverview(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null || !camp.modules.includes('oddily')) {
      return null;
    }

    const { active } = await this.loadActiveParticipants(turnus.id);
    const activeIds = active.map(({ id }) => id);
    const groups = await this.oddily.listByTurnus(turnus.id);
    const assignments = await this.oddily.listAssignmentsOf(activeIds);
    const vedouciByOddil = camp.modules.includes('vedouci')
      ? await this.loadVedouciNamesByOddil(turnus.id)
      : new Map<string, string[]>();

    const model = buildOddilyOverview(
      groups.map((oddil) => ({
        id: oddil.id,
        name: oddil.name,
        vedouciNames: vedouciByOddil.get(oddil.id) ?? [],
      })),
      active.map((participant) => ({
        id: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        gender: genderOf(participant.answers.gender),
        ageOnStart: participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
        oddilId: assignments.get(participant.id) ?? null,
      })),
    );

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      OddilyOverviewDocument,
      {
        turnusName: turnus.name,
        generatedAtLabel: czechDateTime(this.clock.now()),
        model,
      },
      branding,
    );

    return {
      fileName: `prehled-oddilu-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render Karta oddílu PDF inside the background worker for the given job.
   * Guardian phone numbers are loaded and rendered strictly when `job.params.includeGuardianPhones === true`.
   * @param job the pending PDF job row
   */
  private async renderKartaOddilu(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null || !camp.modules.includes('oddily')) {
      return null;
    }

    const includeGuardianPhones = job.params.includeGuardianPhones === true;
    const { active, liveRegistrationIds } = await this.loadActiveParticipants(turnus.id);
    const activeIds = active.map(({ id }) => id);
    const groups = await this.oddily.listByTurnus(turnus.id);
    const assignments = await this.oddily.listAssignmentsOf(activeIds);
    const vedouciByOddil = camp.modules.includes('vedouci')
      ? await this.loadVedouciNamesByOddil(turnus.id)
      : new Map<string, string[]>();
    const nefotitFlags = camp.modules.includes('consents')
      ? await this.consentSignatures.hasDeclinedOrMissingOf(camp.id, activeIds)
      : new Map<string, boolean>();
    const guardiansByReg = includeGuardianPhones
      ? await this.registrations.listGuardiansOf(liveRegistrationIds)
      : new Map<string, GuardianFields[]>();

    const model = buildKartaOddilu({
      oddily: groups.map((oddil) => ({
        id: oddil.id,
        name: oddil.name,
        vedouciNames: vedouciByOddil.get(oddil.id) ?? [],
      })),
      participants: active.map((participant) => ({
        id: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        ageOnStart: participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
        oddilId: assignments.get(participant.id) ?? null,
        nefotit: nefotitFlags.get(participant.id) ?? false,
        guardianPhone: includeGuardianPhones
          ? primaryGuardianContact(guardiansByReg.get(participant.registrationId)).phone
          : null,
      })),
      startDate: turnus.startDate,
      endDate: turnus.endDate,
      includeGuardianPhones,
    });

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      KartaOddiluDocument,
      {
        turnusName: turnus.name,
        turnusDatesLabel: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        generatedAtLabel: czechDateTime(this.clock.now()),
        model,
      },
      branding,
    );

    return {
      fileName: `karta-oddilu-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render portrait A4 Bezinfekčnost vedoucích PDF inside the background worker for the Turnus's assigned
   * Vedoucí (printing Datum narození and never rodné číslo).
   * @param job the pending PDF job row
   */
  private async renderBezinfekcnostVedoucich(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null || !camp.modules.includes('vedouci')) {
      return null;
    }

    const staff = await this.vedouci.listTurnusVedouciForBezinfekcnost(turnus.id);
    const model = buildBezinfekcnostVedoucich(staff);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      BezinfekcnostVedoucichDocument,
      {
        turnusName: turnus.name,
        turnusDatesLabel: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        model,
      },
      branding,
    );

    return {
      fileName: `bezinfekcnost-vedoucich-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Build the ordered dynamic checklist columns for Nástupní listina: Payment + active Consents + Health record
   * (when enabled and published) + required Documents.
   * @param campId Camp id
   * @param modules enabled Camp modules
   */
  private async buildChecklistColumns(campId: string, modules: readonly string[]): Promise<NastupniChecklistColumn[]> {
    const columns: NastupniChecklistColumn[] = [{ key: 'payment', label: 'Platba' }];

    if (modules.includes('consents')) {
      const campConsents = await this.consents.listByCamp(campId);
      const newestByConsent = new Map(
        (await this.consents.listNewestVersionsOf(campConsents.map(({ id }) => id))).map((version) => [
          version.consentId,
          version,
        ]),
      );

      for (const consent of campConsents) {
        const version = newestByConsent.get(consent.id);

        if (version !== undefined) {
          columns.push({ key: `consent:${consent.id}`, label: version.title });
        }
      }
    }

    if (modules.includes('healthRecord')) {
      const latestHealthVersion = await this.healthForms.getLatestVersion(campId);

      if (latestHealthVersion !== null) {
        columns.push({ key: 'health_record', label: 'Zdravotní list' });
      }
    }

    if (modules.includes('documents')) {
      const requirements = (await this.documentTypes.listByCamp(campId)).filter(({ kind }) => kind === 'requirement');

      for (const requirement of requirements) {
        columns.push({ key: `document:${requirement.id}`, label: requirement.name });
      }
    }

    return columns;
  }

  /**
   * Load transport configuration and whether any active Participant of the Turnus has no boarding place selected.
   * @param campId Camp id
   * @param turnusId Turnus id
   */
  private async loadTurnusTransport(
    campId: string,
    turnusId: string,
  ): Promise<{
    transportEnabled: boolean;
    configuredPlaces: NastupniConfiguredPlace[];
    hasUnset: boolean;
  }> {
    const liveRegistrations = (await this.registrations.listByTurnus(turnusId)).filter(
      ({ erasedAt }) => erasedAt === null,
    );
    const versions = await this.forms.listVersionsByIds([
      ...new Set(liveRegistrations.map(({ formVersionId }) => formVersionId)),
    ]);
    const latest = await this.forms.getLatestVersion(campId);
    const { transportEnabled, configuredPlaces } = extractTransportOptions(
      latest?.definition ?? null,
      versions.map(({ definition }) => definition),
    );

    if (!transportEnabled) {
      return { transportEnabled: false, configuredPlaces: [], hasUnset: false };
    }

    const activeParticipants = (
      await this.registrations.listParticipantsOf(liveRegistrations.map(({ id }) => id))
    ).filter(({ status }) => status === 'registered');
    const activeRegistrationIds = new Set(activeParticipants.map(({ registrationId }) => registrationId));
    const hasUnset = liveRegistrations.some((registration) => {
      if (!activeRegistrationIds.has(registration.id)) {
        return false;
      }

      const transport = registration.answers.transport;

      return typeof transport !== 'string' || transport.trim() === '';
    });

    return { transportEnabled, configuredPlaces, hasUnset };
  }

  /**
   * Load active (non-Cancelled, non-Erased) Participants and live Registration ids for a Turnus.
   * @param turnusId Turnus id
   */
  private async loadActiveParticipants(turnusId: string): Promise<{
    liveRegistrationIds: string[];
    active: ParticipantEntity[];
  }> {
    const liveRegistrations = (await this.registrations.listByTurnus(turnusId)).filter(
      ({ erasedAt }) => erasedAt === null,
    );
    const liveRegistrationIds = liveRegistrations.map(({ id }) => id);
    const active = (await this.registrations.listParticipantsOf(liveRegistrationIds)).filter(
      ({ status }) => status === 'registered',
    );

    return { liveRegistrationIds, active };
  }

  /**
   * Load assigned Vedoucí display names grouped by Oddíl id for a Turnus (minimal identity only, no Vedoucí read needed).
   * @param turnusId Turnus id
   */
  private async loadVedouciNamesByOddil(turnusId: string): Promise<Map<string, string[]>> {
    const staff = await this.vedouci.listTurnusVedouciSummary(turnusId);
    const assignments = await this.vedouci.listOddilAssignmentsByTurnus(turnusId);
    const oddilByVedouci = new Map(assignments.map(({ vedouciId, oddilId }) => [vedouciId, oddilId]));
    const byOddil = new Map<string, string[]>();

    for (const person of staff) {
      const oddilId = oddilByVedouci.get(person.id);

      if (oddilId === undefined) {
        continue;
      }

      const fullName = `${person.firstName} ${person.lastName}`.trim();
      const bucket = byOddil.get(oddilId);

      if (bucket === undefined) {
        byOddil.set(oddilId, [fullName]);
      } else {
        bucket.push(fullName);
      }
    }

    return byOddil;
  }

  /**
   * Ensure the caller is an admin or Platform operator and return their actor id.
   * @param actor request actor
   * @throws {Error} when a non-admin actor reaches an admin printout method
   */
  private requireAdminActor(actor: Actor): string {
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin requests an operational printout');
    }

    return actor.identity;
  }
}
