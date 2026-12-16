import { ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';

import { isRegistrationFieldKey, REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import type { GeneratedPdfJob } from '@repo/schema/documents';
import {
  answerValueSchema,
  sensitiveKeys,
  withOptionLabels,
  type Answers,
  type FormDefinition,
} from '@repo/schema/form-engine';
import {
  HEALTH_SWIMMER_LEVELS,
  isHealthFieldKey,
  resolveClinicalInsurer,
  type HealthFormDefinition,
  type HealthSwimmerLevel,
} from '@repo/schema/health';
import { ageOnStart, PARTICIPANT_GENDERS, type ParticipantGender } from '@repo/schema/oddily';
import {
  buildHealthLogPrintout,
  buildMedicationSchedule,
  buildMedicHealthSummary,
  buildOddilHealthHandout,
  buildTickDepartureSlip,
  CLINICAL_PRINTOUT_GROUP_BY,
  type ClinicalAnswerEntry,
  type ClinicalPrintoutGroupBy,
  type PrintoutErrorCode,
  type RequestGroupedClinicalPrintoutBody,
  type RequestHealthLogPrintoutBody,
} from '@repo/schema/printouts';
import { czechDate, czechDateTime } from '@repo/schema/shared';

import type { Actor } from '../../../core/audit/actor.ts';
import { AuditService } from '../../../core/audit/audit.service.ts';
import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { DocumentService } from '../../../core/documents/document.service.ts';
import type { OrganisationCipher } from '../../../core/encryption/cipher.ts';
import { EncryptionService } from '../../../core/encryption/encryption.service.ts';
import { Clock } from '../../../core/ports/clock/clock.port.ts';
import { CampRepository } from '../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../repositories/camps/registration-form/registration-form.repository.ts';
import { TurnusRepository } from '../../../repositories/camps/turnus/turnus.repository.ts';
import type { GeneratedPdfJobRow } from '../../../repositories/documents/pdf-job/generated-pdf-job.repository.ts';
import { HealthFormRepository } from '../../../repositories/health/health-form/health-form.repository.ts';
import { openHealthIncidentPayload } from '../../../repositories/health/health-log/health-log-payload.helper.ts';
import { HealthLogRepository } from '../../../repositories/health/health-log/health-log.repository.ts';
import {
  EMPTY_HEALTH_PAYLOAD,
  openHealthPayload,
} from '../../../repositories/health/health-record/health-record-payload.helper.ts';
import { HealthRecordRepository } from '../../../repositories/health/health-record/health-record.repository.ts';
import { OddilRepository } from '../../../repositories/oddily/oddil/oddil.repository.ts';
import { OrganisationRepository } from '../../../repositories/organisations/organisation/organisation.repository.ts';
import type { ParticipantEntity } from '../../../repositories/registrations/participant/participant.entity.ts';
import type { RegistrationEntity } from '../../../repositories/registrations/registration/registration.entity.ts';
import {
  RegistrationRepository,
  type StoredAnswers,
} from '../../../repositories/registrations/registration/registration.repository.ts';
import { VedouciRepository } from '../../../repositories/vedouci/vedouci/vedouci.repository.ts';
import { effectiveBranding } from '../../camps/camp-branding/services/camp-branding.service.ts';
import {
  GeneratedPdfJobService,
  type RenderedPdf,
} from '../../documents/pdf-jobs/services/generated-pdf-job.service.ts';
import { formatAnswerValue } from '../templates/clinical-labels.ts';
import { HealthLogDocument } from '../templates/health-log.document.tsx';
import { HealthSummaryMedicDocument } from '../templates/health-summary-medic.document.tsx';
import { HealthSummaryOddilyDocument } from '../templates/health-summary-oddily.document.tsx';
import { MedicationScheduleDocument } from '../templates/medication-schedule.document.tsx';
import { TickDepartureSlipDocument } from '../templates/tick-departure-slip.document.tsx';

const GENDERS: ReadonlySet<string> = new Set(PARTICIPANT_GENDERS);
const SWIMMERS: ReadonlySet<string> = new Set(HEALTH_SWIMMER_LEVELS);
const GROUP_MODES: ReadonlySet<string> = new Set(CLINICAL_PRINTOUT_GROUP_BY);
const sealedAnswersSchema = z.record(z.string(), answerValueSchema);

function moduleDisabled(message: string): ForbiddenException {
  const code: PrintoutErrorCode = 'printout_module_disabled';

  return new ForbiddenException({ code, message });
}

function genderOf(value: unknown): ParticipantGender | null {
  return typeof value === 'string' && GENDERS.has(value) ? (value as ParticipantGender) : null;
}

function swimmerOf(value: unknown): HealthSwimmerLevel | null {
  return typeof value === 'string' && SWIMMERS.has(value) ? (value as HealthSwimmerLevel) : null;
}

function groupByOf(value: unknown): ClinicalPrintoutGroupBy {
  return typeof value === 'string' && GROUP_MODES.has(value) ? (value as ClinicalPrintoutGroupBy) : 'alphabetical';
}

function optionalString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
}

function optionalBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function openStoredAnswers(cipher: OrganisationCipher | null, stored: StoredAnswers): Answers {
  if (stored.encryptedAnswers === null || cipher === null) {
    return stored.answers;
  }

  return {
    ...stored.answers,
    ...sealedAnswersSchema.parse(JSON.parse(cipher.decrypt(stored.encryptedAnswers))),
  };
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

function extractCustomHealthAnswers(
  answers: Answers,
  definition: HealthFormDefinition | undefined,
): ClinicalAnswerEntry[] {
  if (definition === undefined) {
    return [];
  }

  const customById = new Map(definition.custom.map((field) => [field.id, field]));
  const entries: ClinicalAnswerEntry[] = [];

  for (const [key, value] of Object.entries(answers)) {
    if (isHealthFieldKey(key) || value === null || value === '') {
      continue;
    }

    const field = customById.get(key);
    const formatted = formatAnswerValue(field === undefined ? value : withOptionLabels(field, value));

    if (formatted !== '' && formatted !== '-') {
      entries.push({ label: field?.label ?? key, value: formatted });
    }
  }

  return entries;
}

function extractRegistrationHealthFields(
  answers: Answers,
  version: FormDefinition | undefined,
  published: readonly FormDefinition[],
): { healthNote: string | null; otherAnswers: ClinicalAnswerEntry[] } {
  const healthNote = optionalString(answers.healthNote);

  if (version === undefined) {
    return { healthNote, otherAnswers: [] };
  }

  const sensitive = sensitiveKeys([version, ...published], REGISTRATION_FIELD_CATALOGUE);
  const newest = [...published].reverse();
  const otherAnswers: ClinicalAnswerEntry[] = [];

  for (const [key, value] of Object.entries(answers)) {
    if (key === 'healthNote' || sensitive.get(key) !== 'health' || value === null || value === '') {
      continue;
    }

    if (isRegistrationFieldKey(key)) {
      continue;
    }

    const custom = [version, ...newest].flatMap(({ custom: fields }) => fields).find(({ id }) => id === key);
    const formatted = formatAnswerValue(custom === undefined ? value : withOptionLabels(custom, value));

    if (formatted !== '' && formatted !== '-') {
      otherAnswers.push({ label: custom?.label ?? key, value: formatted });
    }
  }

  return { healthNote, otherAnswers };
}

// Clinical Turnus & per-Participant printouts, all gated on Health: read, audited as `health_printout.create`
// (hidden from admins without Health: read), excluding Cancelled Participants, and running on the shared
// async `generated_pdf_jobs` + encrypted `FileService` pipeline.
@Injectable()
export class ClinicalPrintoutsService implements OnModuleInit {
  constructor(
    private readonly pdfJobs: GeneratedPdfJobService,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly registrationForms: RegistrationFormRepository,
    private readonly registrations: RegistrationRepository,
    private readonly healthForms: HealthFormRepository,
    private readonly healthRecords: HealthRecordRepository,
    private readonly healthLog: HealthLogRepository,
    private readonly oddily: OddilRepository,
    private readonly vedouci: VedouciRepository,
    private readonly encryption: EncryptionService,
    private readonly documents: DocumentService,
    private readonly audit: AuditService,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public onModuleInit(): void {
    this.pdfJobs.registerRenderer({
      kind: 'health_summary_medic',
      render: (job) => this.renderHealthSummaryMedic(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'health_summary_oddily',
      render: (job) => this.renderHealthSummaryOddily(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'medication_schedule',
      render: (job) => this.renderMedicationSchedule(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'health_log',
      render: (job) => this.renderHealthLog(job),
    });
    this.pdfJobs.registerRenderer({
      kind: 'tick_departure_slip',
      render: (job) => this.renderTickDepartureSlip(job),
    });
  }

  /**
   * Enqueue Zdravotní přehled pro zdravotníka PDF for a Turnus; Health: read, audited as `health_printout.create`.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @param body optional grouping mode (alphabetical or by Oddíl)
   */
  public async requestHealthSummaryMedic(
    actor: Actor,
    turnusId: string,
    body: RequestGroupedClinicalPrintoutBody,
  ): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const groupBy: ClinicalPrintoutGroupBy =
      body.groupBy === 'oddil' && camp.modules.includes('oddily') ? 'oddil' : 'alphabetical';

    const job = await this.pdfJobs.enqueue({
      kind: 'health_summary_medic',
      campId: camp.id,
      turnusId: turnus.id,
      params: { groupBy },
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'health_printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'health_summary_medic', groupBy } },
    });

    return job;
  }

  /**
   * Enqueue privacy-minimized Zdravotní přehled pro vedoucí oddílů PDF (1 page break per Oddíl); Health: read,
   * requires `oddily` module on, audited as `health_printout.create`.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @throws {ForbiddenException} printout_module_disabled when the Camp's oddily module is off
   */
  public async requestHealthSummaryOddily(actor: Actor, turnusId: string): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('oddily')) {
      throw moduleDisabled('Oddíly module is disabled for this Camp');
    }

    const job = await this.pdfJobs.enqueue({
      kind: 'health_summary_oddily',
      campId: camp.id,
      turnusId: turnus.id,
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'health_printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'health_summary_oddily' } },
    });

    return job;
  }

  /**
   * Enqueue landscape A4 Rozpis podávání léků PDF (`selfAdminister: false` only); Health: read, requires
   * `healthRecord` module on, audited as `health_printout.create`.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @param body optional grouping mode (alphabetical or by Oddíl)
   * @throws {ForbiddenException} printout_module_disabled when the Camp's healthRecord module is off
   */
  public async requestMedicationSchedule(
    actor: Actor,
    turnusId: string,
    body: RequestGroupedClinicalPrintoutBody,
  ): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('healthRecord')) {
      throw moduleDisabled('Health record module is disabled for this Camp');
    }

    const groupBy: ClinicalPrintoutGroupBy =
      body.groupBy === 'oddil' && camp.modules.includes('oddily') ? 'oddil' : 'alphabetical';

    const job = await this.pdfJobs.enqueue({
      kind: 'medication_schedule',
      campId: camp.id,
      turnusId: turnus.id,
      params: { groupBy },
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'health_printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'medication_schedule', groupBy } },
    });

    return job;
  }

  /**
   * Enqueue Zdravotnický deník turnusu PDF; Health: read, requires `campHealthLog` module on, audited as
   * `health_printout.create`.
   * @param actor requesting admin or operator
   * @param turnusId Turnus id
   * @param body optional storno appendix flag (defaults to true)
   * @throws {ForbiddenException} printout_module_disabled when the Camp's campHealthLog module is off
   */
  public async requestHealthLog(
    actor: Actor,
    turnusId: string,
    body: RequestHealthLogPrintoutBody,
  ): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('campHealthLog')) {
      throw moduleDisabled('Camp health log module is disabled for this Camp');
    }

    const includeCancelled = body.includeCancelled ?? true;
    const job = await this.pdfJobs.enqueue({
      kind: 'health_log',
      campId: camp.id,
      turnusId: turnus.id,
      params: { includeCancelled },
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'health_printout.create',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { kind: 'health_log', includeCancelled } },
    });

    return job;
  }

  /**
   * Enqueue single-child Přehled klíšťat pro rodiče při odjezdu A4 slip; Health: read, requires `campHealthLog`
   * module on, Registered non-Cancelled non-Erased Participant only, audited as `health_printout.create`.
   * @param actor requesting admin or operator
   * @param participantId Participant id
   * @throws {NotFoundException} when the Participant is missing, Cancelled or Erased
   * @throws {ForbiddenException} printout_module_disabled when the Camp's campHealthLog module is off
   */
  public async requestTickDepartureSlip(actor: Actor, participantId: string): Promise<GeneratedPdfJob> {
    const adminId = this.requireAdminActor(actor);
    const participant = await this.registrations.getParticipantOrThrow(participantId);

    if (participant.status !== 'registered') {
      throw new NotFoundException();
    }

    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('campHealthLog')) {
      throw moduleDisabled('Camp health log module is disabled for this Camp');
    }

    const job = await this.pdfJobs.enqueue({
      kind: 'tick_departure_slip',
      campId: camp.id,
      turnusId: turnus.id,
      participantId: participant.id,
      requestedByActorKind: 'admin',
      requestedByActorId: adminId,
    });

    await this.audit.record(actor, {
      action: 'health_printout.create',
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: { kind: 'tick_departure_slip' } },
    });

    return job;
  }

  /**
   * Render Zdravotní přehled pro zdravotníka PDF inside the background worker.
   * @param job pending PDF job row
   */
  private async renderHealthSummaryMedic(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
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

    const { liveRegistrations, active } = await this.loadActiveParticipants(turnus.id);
    const registrationIds = liveRegistrations.map(({ id }) => id);
    const registrationById = new Map(liveRegistrations.map((registration) => [registration.id, registration]));
    const activeIds = active.map(({ id }) => id);
    const guardiansByReg = await this.registrations.listGuardiansOf(registrationIds);
    const records = await this.healthRecords.listByParticipants(activeIds);
    const recordByParticipant = new Map(records.map((row) => [row.participantId, row]));

    const healthVersionIds = [...new Set(records.map(({ formVersionId }) => formVersionId))];
    const healthVersionsById = new Map(
      (await this.healthForms.listVersionsByIds(healthVersionIds)).map((version) => [version.id, version.definition]),
    );
    const regVersionIds = [...new Set(liveRegistrations.map(({ formVersionId }) => formVersionId))];
    const regVersionsById = new Map(
      (await this.registrationForms.listVersionsByIds(regVersionIds)).map((version) => [
        version.id,
        version.definition,
      ]),
    );
    const publishedRegForms = (await this.registrationForms.listPublished(camp.id)).map(({ definition }) => definition);

    const oddilyEnabled = camp.modules.includes('oddily');
    const groups = oddilyEnabled ? await this.oddily.listByTurnus(turnus.id) : [];
    const oddilById = new Map(groups.map((oddil) => [oddil.id, oddil.name]));
    const assignments = oddilyEnabled ? await this.oddily.listAssignmentsOf(activeIds) : new Map<string, string>();

    const needsCipher = records.length > 0 || active.some(({ encryptedAnswers }) => encryptedAnswers !== null);
    const cipher = needsCipher ? await this.encryption.cipher() : null;

    const model = buildMedicHealthSummary({
      oddilyEnabled,
      oddily: groups.map(({ id, name }) => ({ id, name })),
      groupBy: groupByOf(job.params.groupBy),
      participants: active.map((participant) => {
        const regAnswers = openStoredAnswers(cipher, participant);
        const row = recordByParticipant.get(participant.id) ?? null;
        const payload = row !== null && cipher !== null ? openHealthPayload(cipher, row) : EMPTY_HEALTH_PAYLOAD;
        const healthAnswers = payload.answers;
        const assignedOddilId = oddilyEnabled ? (assignments.get(participant.id) ?? null) : null;
        const registration = registrationById.get(participant.registrationId);
        const regFormDef = registration === undefined ? undefined : regVersionsById.get(registration.formVersionId);
        const regHealth = extractRegistrationHealthFields(regAnswers, regFormDef, publishedRegForms);
        const guardians = (guardiansByReg.get(participant.registrationId) ?? []).map((guardian) => ({
          name: `${guardian.firstName} ${guardian.lastName}`.trim() || '-',
          phone: optionalString(guardian.phone),
        }));

        return {
          id: participant.id,
          firstName: participant.firstName,
          lastName: participant.lastName,
          birthDate: participant.birthDate,
          ageOnStart: participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
          oddilId: assignedOddilId,
          oddilName: assignedOddilId === null ? null : (oddilById.get(assignedOddilId) ?? null),
          birthNumber: optionalString(regAnswers.birthNumber),
          insurer: resolveClinicalInsurer(healthAnswers, regAnswers),
          gpName: optionalString(healthAnswers.gpName),
          gpPhone: optionalString(healthAnswers.gpPhone),
          guardians,
          status: row?.status ?? 'not_done',
          source: row?.source ?? null,
          cave: optionalString(healthAnswers.cave),
          hasEpipen: healthAnswers.hasEpipen === true,
          allergiesFood: optionalString(healthAnswers.allergiesFood),
          allergiesInsect: optionalString(healthAnswers.allergiesInsect),
          allergiesMedication: optionalString(healthAnswers.allergiesMedication),
          allergiesOther: optionalString(healthAnswers.allergiesOther),
          dietRestrictions: optionalString(healthAnswers.dietRestrictions),
          swimmer: swimmerOf(healthAnswers.swimmer),
          bedwetting: optionalBoolean(healthAnswers.bedwetting),
          chronicConditions: optionalString(healthAnswers.chronicConditions),
          psychologicalNotes: optionalString(healthAnswers.psychologicalNotes),
          additionalInfo: optionalString(healthAnswers.additionalInfo),
          medications: payload.medications,
          customAnswers:
            row === null ? [] : extractCustomHealthAnswers(healthAnswers, healthVersionsById.get(row.formVersionId)),
          registrationHealthNote: regHealth.healthNote,
          registrationOtherHealthAnswers: regHealth.otherAnswers,
        };
      }),
    });

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      HealthSummaryMedicDocument,
      {
        turnusName: turnus.name,
        turnusDatesLabel: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        generatedAtLabel: czechDateTime(this.clock.now()),
        model,
      },
      branding,
    );

    return {
      fileName: `zdravotni-prehled-zdravotnik-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render privacy-minimized Zdravotní přehled pro vedoucí oddílů PDF inside the background worker.
   * Deliberately never loads Guardian contacts, Oddíly notes, rodné číslo, insurer, GP or addresses.
   * @param job pending PDF job row
   */
  private async renderHealthSummaryOddily(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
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
    const records = await this.healthRecords.listByParticipants(activeIds);
    const recordByParticipant = new Map(records.map((row) => [row.participantId, row]));

    const needsCipher = records.length > 0 || active.some(({ encryptedAnswers }) => encryptedAnswers !== null);
    const cipher = needsCipher ? await this.encryption.cipher() : null;

    const model = buildOddilHealthHandout({
      oddily: groups.map((oddil) => ({
        id: oddil.id,
        name: oddil.name,
        vedouciNames: vedouciByOddil.get(oddil.id) ?? [],
      })),
      participants: active.map((participant) => {
        const regAnswers = openStoredAnswers(cipher, participant);
        const row = recordByParticipant.get(participant.id) ?? null;
        const payload = row !== null && cipher !== null ? openHealthPayload(cipher, row) : EMPTY_HEALTH_PAYLOAD;
        const healthAnswers = payload.answers;

        return {
          id: participant.id,
          firstName: participant.firstName,
          lastName: participant.lastName,
          gender: genderOf(participant.answers.gender),
          birthDate: participant.birthDate,
          ageOnStart: participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
          oddilId: assignments.get(participant.id) ?? null,
          status: row?.status ?? 'not_done',
          source: row?.source ?? null,
          cave: optionalString(healthAnswers.cave),
          hasEpipen: healthAnswers.hasEpipen === true,
          allergiesFood: optionalString(healthAnswers.allergiesFood),
          allergiesInsect: optionalString(healthAnswers.allergiesInsect),
          allergiesMedication: optionalString(healthAnswers.allergiesMedication),
          allergiesOther: optionalString(healthAnswers.allergiesOther),
          dietRestrictions: optionalString(healthAnswers.dietRestrictions),
          swimmer: swimmerOf(healthAnswers.swimmer),
          bedwetting: optionalBoolean(healthAnswers.bedwetting),
          medications: payload.medications,
          chronicConditions: optionalString(healthAnswers.chronicConditions),
          psychologicalNotes: optionalString(healthAnswers.psychologicalNotes),
          additionalInfo: optionalString(healthAnswers.additionalInfo),
          registrationHealthNote: optionalString(regAnswers.healthNote),
        };
      }),
    });

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      HealthSummaryOddilyDocument,
      {
        turnusName: turnus.name,
        turnusDatesLabel: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        generatedAtLabel: czechDateTime(this.clock.now()),
        model,
      },
      branding,
    );

    return {
      fileName: `zdravotni-prehled-vedouci-oddilu-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render landscape A4 Rozpis podávání léků PDF (`selfAdminister: false` only) inside the background worker.
   * @param job pending PDF job row
   */
  private async renderMedicationSchedule(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null || !camp.modules.includes('healthRecord')) {
      return null;
    }

    const { active } = await this.loadActiveParticipants(turnus.id);
    const activeIds = active.map(({ id }) => id);
    const records = await this.healthRecords.listByParticipants(activeIds);
    const recordByParticipant = new Map(records.map((row) => [row.participantId, row]));
    const cipher = records.length > 0 ? await this.encryption.cipher() : null;

    const oddilyEnabled = camp.modules.includes('oddily');
    const groups = oddilyEnabled ? await this.oddily.listByTurnus(turnus.id) : [];
    const oddilById = new Map(groups.map((oddil) => [oddil.id, oddil.name]));
    const assignments = oddilyEnabled ? await this.oddily.listAssignmentsOf(activeIds) : new Map<string, string>();

    const model = buildMedicationSchedule({
      oddilyEnabled,
      oddily: groups.map(({ id, name }) => ({ id, name })),
      groupBy: groupByOf(job.params.groupBy),
      startDate: turnus.startDate,
      endDate: turnus.endDate,
      participants: active.map((participant) => {
        const row = recordByParticipant.get(participant.id) ?? null;
        const payload = row !== null && cipher !== null ? openHealthPayload(cipher, row) : EMPTY_HEALTH_PAYLOAD;
        const assignedOddilId = oddilyEnabled ? (assignments.get(participant.id) ?? null) : null;

        return {
          id: participant.id,
          firstName: participant.firstName,
          lastName: participant.lastName,
          oddilId: assignedOddilId,
          oddilName: assignedOddilId === null ? null : (oddilById.get(assignedOddilId) ?? null),
          medications: payload.medications,
        };
      }),
    });

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      MedicationScheduleDocument,
      {
        turnusName: turnus.name,
        turnusDatesLabel: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        generatedAtLabel: czechDateTime(this.clock.now()),
        model,
      },
      branding,
    );

    return {
      fileName: `rozpis-podavani-leku-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render chronological Zdravotnický deník turnusu PDF inside the background worker, excluding Cancelled
   * Participants and optionally appending soft-cancelled records in a Storno appendix.
   * @param job pending PDF job row
   */
  private async renderHealthLog(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.turnusId === null) {
      return null;
    }

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null || !camp.modules.includes('campHealthLog')) {
      return null;
    }

    const includeCancelled = job.params.includeCancelled !== false;
    const { active } = await this.loadActiveParticipants(turnus.id);
    const activeById = new Map(active.map((participant) => [participant.id, participant]));
    const activeIds = active.map(({ id }) => id);

    const oddilyEnabled = camp.modules.includes('oddily');
    const oddilById = oddilyEnabled
      ? new Map((await this.oddily.listByTurnus(turnus.id)).map((oddil) => [oddil.id, oddil.name]))
      : new Map<string, string>();
    const assignments = oddilyEnabled ? await this.oddily.listAssignmentsOf(activeIds) : new Map<string, string>();

    const rawIncidents = (await this.healthLog.listIncidentsByTurnus(turnus.id, { includeCancelled })).filter(
      ({ participantId }) => activeById.has(participantId),
    );
    const rawTicks = (await this.healthLog.listTicksByTurnus(turnus.id, { includeCancelled })).filter(
      ({ participantId }) => activeById.has(participantId),
    );
    const latestRevisions = await this.healthLog.listLatestRevisionsOf(rawIncidents.map(({ id }) => id));
    const needsCipher =
      rawIncidents.length > 0 ||
      rawTicks.some(
        ({ encryptedNote, encryptedCancelReason }) => encryptedNote !== null || encryptedCancelReason !== null,
      );
    const cipher = needsCipher ? await this.encryption.cipher() : null;

    const incidents = rawIncidents.flatMap((incident) => {
      const participant = activeById.get(incident.participantId);
      const rev = latestRevisions.get(incident.id);

      if (participant === undefined || rev === undefined || cipher === null) {
        return [];
      }

      const payload = openHealthIncidentPayload(cipher, rev.latest.encryptedPayload);
      const assignedOddilId = oddilyEnabled ? assignments.get(participant.id) : undefined;

      return [
        {
          id: incident.id,
          participantId: participant.id,
          participantFirstName: participant.firstName,
          participantLastName: participant.lastName,
          oddilName: assignedOddilId === undefined ? null : (oddilById.get(assignedOddilId) ?? null),
          occurredAt: incident.occurredAt.toISOString(),
          description: payload.description,
          procedure: payload.procedure,
          signature: payload.signature,
          revisionCount: rev.count,
          visibleToGuardians: incident.visibleToGuardians,
          cancelledAt: incident.cancelledAt?.toISOString() ?? null,
          cancelReason: incident.encryptedCancelReason === null ? null : cipher.decrypt(incident.encryptedCancelReason),
          createdAt: incident.createdAt.toISOString(),
        },
      ];
    });

    const ticks = rawTicks.flatMap((tick) => {
      const participant = activeById.get(tick.participantId);

      if (participant === undefined) {
        return [];
      }

      const assignedOddilId = oddilyEnabled ? assignments.get(participant.id) : undefined;

      return [
        {
          id: tick.id,
          participantId: participant.id,
          participantFirstName: participant.firstName,
          participantLastName: participant.lastName,
          oddilName: assignedOddilId === undefined ? null : (oddilById.get(assignedOddilId) ?? null),
          sequenceNumber: tick.sequenceNumber,
          side: tick.side,
          removalStatus: tick.removalStatus,
          foundAt: tick.foundAt.toISOString(),
          note: tick.encryptedNote === null || cipher === null ? null : cipher.decrypt(tick.encryptedNote),
          cancelledAt: tick.cancelledAt?.toISOString() ?? null,
          cancelReason:
            tick.encryptedCancelReason === null || cipher === null ? null : cipher.decrypt(tick.encryptedCancelReason),
          createdAt: tick.createdAt.toISOString(),
        },
      ];
    });

    const model = buildHealthLogPrintout({ includeCancelled, incidents, ticks });
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      HealthLogDocument,
      {
        turnusName: turnus.name,
        turnusDatesLabel: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        generatedAtLabel: czechDateTime(this.clock.now()),
        model,
      },
      branding,
    );

    return {
      fileName: `zdravotnicky-denik-${safeFileSlug(turnus.name)}.pdf`,
      bytes,
    };
  }

  /**
   * Render single-child Přehled klíšťat pro rodiče při odjezdu A4 slip inside the background worker.
   * @param job pending PDF job row
   */
  private async renderTickDepartureSlip(job: GeneratedPdfJobRow): Promise<RenderedPdf | null> {
    if (job.participantId === null || job.turnusId === null) {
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

    const turnus = await this.turnusy.getById(job.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null || !camp.modules.includes('campHealthLog')) {
      return null;
    }

    let oddilName: string | null = null;

    if (camp.modules.includes('oddily')) {
      const assignments = await this.oddily.listAssignmentsOf([participant.id]);
      const oddilId = assignments.get(participant.id);

      if (oddilId !== undefined) {
        oddilName = (await this.oddily.listByTurnus(turnus.id)).find(({ id }) => id === oddilId)?.name ?? null;
      }
    }

    const rawTicks = await this.healthLog.listTicksByTurnus(turnus.id, {
      participantId: participant.id,
      includeCancelled: false,
    });

    // Deliberately never decrypts internal medic `encryptedNote` - only numbered locations, found dates and
    // removal status appear on the parent departure slip.
    const model = buildTickDepartureSlip({
      participant: {
        id: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        birthDate: participant.birthDate,
        oddilName,
      },
      ticks: rawTicks.map((tick) => ({
        id: tick.id,
        sequenceNumber: tick.sequenceNumber,
        side: tick.side,
        xPct: tick.xPct,
        yPct: tick.yPct,
        removalStatus: tick.removalStatus,
        foundAt: tick.foundAt.toISOString(),
        cancelledAt: tick.cancelledAt?.toISOString() ?? null,
      })),
    });

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = { displayName: camp.name, ...effectiveBranding(camp, organisation) };
    const bytes = await this.documents.render(
      TickDepartureSlipDocument,
      {
        turnusName: turnus.name,
        turnusDatesLabel: `${czechDate(turnus.startDate)} - ${czechDate(turnus.endDate)}`,
        generatedAtLabel: czechDateTime(this.clock.now()),
        model,
      },
      branding,
    );

    return {
      fileName: `prehled-klistat-${safeFileSlug(`${participant.lastName}-${participant.firstName}`)}.pdf`,
      bytes,
    };
  }

  /**
   * Load non-Erased Registrations and active Registered Participants for a Turnus.
   * @param turnusId Turnus id
   */
  private async loadActiveParticipants(turnusId: string): Promise<{
    liveRegistrations: RegistrationEntity[];
    active: ParticipantEntity[];
  }> {
    const liveRegistrations = (await this.registrations.listByTurnus(turnusId)).filter(
      ({ erasedAt }) => erasedAt === null,
    );
    const liveRegistrationIds = liveRegistrations.map(({ id }) => id);
    const active = (await this.registrations.listParticipantsOf(liveRegistrationIds)).filter(
      ({ status }) => status === 'registered',
    );

    return { liveRegistrations, active };
  }

  /**
   * Load assigned Vedoucí display names grouped by Oddíl id for a Turnus.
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
   * @throws {Error} when a non-admin actor reaches a clinical printout method
   */
  private requireAdminActor(actor: Actor): string {
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin requests a clinical printout');
    }

    return actor.identity;
  }
}
