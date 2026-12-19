import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createElement } from 'react';
import { z } from 'zod';

import { ageOnStart, isRegistrationFieldKey, REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import type { AdminUpload } from '@repo/schema/documents';
import type { FileLink } from '@repo/schema/files';
import {
  answerValueSchema,
  sensitiveKeys,
  withOptionLabels,
  type Answers,
  type FormDefinition,
} from '@repo/schema/form-engine';
import {
  checkHealthAnswers,
  computeHealthTriageFlags,
  DEFAULT_COMPLETE_BY_DAYS_BEFORE_START,
  EMPTY_TRIAGE_FLAGS,
  HEALTH_ATTACHMENT_MAX_COUNT,
  healthRecordCompleteByDate,
  isHealthAttachmentContentType,
  isHealthRecordTurnusLocked,
  resolveClinicalInsurer,
  type AdminHealthAttachmentParams,
  type AdminHealthDocumentRequirement,
  type AdminHealthRecordAttachment,
  type AdminHealthRecordData,
  type AdminParticipantHealthRecordDetail,
  type AdminUploadedHealthRecordAttachment,
  type HealthFormDefinition,
  type HealthRecordErrorCode,
  type markHealthRecordOnPaperEndpoint,
  type RegistrationHealthAnswer,
  type reopenHealthRecordEndpoint,
  type saveAdminHealthRecordEndpoint,
  type TurnusHealthDocumentSummary,
  type TurnusHealthRecords,
  type uploadAdminHealthRecordAttachmentEndpoint,
} from '@repo/schema/health';
import type { EndpointBody, FieldError } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import type { OrganisationCipher } from '../../../../core/encryption/cipher.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import type { FileUpload } from '../../../../core/files/file-upload.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import type { CampEntity } from '../../../../repositories/camps/camp/camp.entity.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import {
  DocumentTypeRepository,
  type DocumentTypeRow,
} from '../../../../repositories/documents/document-type/document-type.repository.ts';
import {
  DocumentUploadRepository,
  type DocumentUploadRow,
} from '../../../../repositories/documents/document-upload/document-upload.repository.ts';
import type { HealthFormVersionEntity } from '../../../../repositories/health/health-form/health-form.entity.ts';
import { HealthFormRepository } from '../../../../repositories/health/health-form/health-form.repository.ts';
import {
  auditHealthRowOf,
  changedHealthEncryptedFields,
  EMPTY_HEALTH_PAYLOAD,
  HEALTH_ATTACHMENT_LIMITS,
  openHealthPayload,
  projectHealthPayloadToDefinition,
  type StoredHealthPayload,
} from '../../../../repositories/health/health-record/health-record-payload.helper.ts';
import type {
  HealthRecordAttachmentEntity,
  HealthRecordEntity,
} from '../../../../repositories/health/health-record/health-record.entity.ts';
import { HealthRecordRepository } from '../../../../repositories/health/health-record/health-record.repository.ts';
import { OddilRepository } from '../../../../repositories/oddily/oddil/oddil.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import type { RegistrationEntity } from '../../../../repositories/registrations/registration/registration.entity.ts';
import {
  RegistrationRepository,
  type StoredAnswers,
} from '../../../../repositories/registrations/registration/registration.repository.ts';
import { CampEmailService } from '../../../camps/camp-email/services/camp-email.service.ts';
import { WebhookDispatchService } from '../../../organisations/webhooks/services/webhook-dispatch.service.ts';
import { ReopenNoteBlock } from '../health-record-reopened.email.tsx';
import { sendHealthRecordReopenedJob } from '../health-record-reopened.job.ts';

type SaveAdminBody = EndpointBody<typeof saveAdminHealthRecordEndpoint>;
type MarkOnPaperBody = EndpointBody<typeof markHealthRecordOnPaperEndpoint>;
type ReopenBody = EndpointBody<typeof reopenHealthRecordEndpoint>;
type UploadAttachmentBody = EndpointBody<typeof uploadAdminHealthRecordAttachmentEndpoint>;

interface LoadedParticipantContext {
  readonly participant: ParticipantEntity;
  readonly registration: RegistrationEntity;
  readonly turnus: TurnusEntity;
  readonly camp: CampEntity;
  readonly latestVersion: HealthFormVersionEntity | null;
  readonly completeByDate: string | null;
  readonly turnusStarted: boolean;
}

const sealedAnswersSchema = z.record(z.string(), answerValueSchema);

function openStoredAnswers(cipher: OrganisationCipher | null, stored: StoredAnswers): Answers {
  if (stored.encryptedAnswers === null || cipher === null) {
    return stored.answers;
  }

  return {
    ...stored.answers,
    ...sealedAnswersSchema.parse(JSON.parse(cipher.decrypt(stored.encryptedAnswers))),
  };
}

function conflict(code: HealthRecordErrorCode, message: string): ConflictException {
  return new ConflictException({ code, message });
}

function healthDocumentApplies(documentType: DocumentTypeRow, turnusId: string): boolean {
  return (
    documentType.kind === 'requirement' &&
    documentType.health &&
    (documentType.turnusIds.length === 0 || documentType.turnusIds.includes(turnusId))
  );
}

// Health-flagged uploads never carry inline links so every file view goes through the audited download endpoint.
function shownHealthUpload(upload: DocumentUploadRow): AdminUpload {
  return {
    id: upload.id,
    status: upload.clearedAt !== null ? 'cleared' : upload.status,
    note: upload.note,
    uploadedAt: upload.uploadedAt.toISOString(),
    uploadedBy: upload.uploadedByEmail,
    byAdmin: upload.uploadedByAdminId !== null,
    hasFile: upload.fileId !== null,
    file: null,
  };
}

function extractRegistrationHealthAnswers(
  answers: Answers,
  version: FormDefinition,
  published: readonly FormDefinition[],
): { healthNote: string | null; otherAnswers: RegistrationHealthAnswer[] } {
  const sensitive = sensitiveKeys([version, ...published], REGISTRATION_FIELD_CATALOGUE);
  const newest = [...published].reverse();
  const rawHealthNote = answers.healthNote;
  const healthNote = typeof rawHealthNote === 'string' && rawHealthNote.trim() !== '' ? rawHealthNote.trim() : null;
  const otherAnswers: RegistrationHealthAnswer[] = [];

  for (const [key, value] of Object.entries(answers)) {
    if (key === 'healthNote' || sensitive.get(key) !== 'health' || value === null || value === '') {
      continue;
    }

    const standard = isRegistrationFieldKey(key) ? REGISTRATION_FIELD_CATALOGUE[key] : undefined;
    const custom =
      standard === undefined
        ? ([version, ...newest].flatMap(({ custom: fields }) => fields).find(({ id }) => id === key) ?? undefined)
        : undefined;

    otherAnswers.push({
      key,
      label: standard === undefined ? (custom?.label ?? key) : null,
      labelKey: standard?.labelKey ?? null,
      value: custom === undefined ? value : withOptionLabels(custom, value),
    });
  }

  return { healthNote, otherAnswers };
}

// Clinical workspace API for /platform/zdravotnik, gated on Health read/write and working without
// Registrations permission. Every read of clinical data writes a health_record.* audit entry.
@Injectable()
export class AdminHealthRecordService {
  private readonly scheme: string;
  private readonly domain: string;

  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly registrationForms: RegistrationFormRepository,
    private readonly healthForms: HealthFormRepository,
    private readonly healthRecords: HealthRecordRepository,
    private readonly oddily: OddilRepository,
    private readonly documentTypes: DocumentTypeRepository,
    private readonly documentUploads: DocumentUploadRepository,
    private readonly campEmails: CampEmailService,
    private readonly files: FileService,
    private readonly encryption: EncryptionService,
    private readonly webhooks: WebhookDispatchService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    config: ConfigService<Env, true>,
  ) {
    this.scheme = config.get('PLATFORM_SCHEME', { infer: true });
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
  }

  /**
   * List Registered Participants of a Turnus with minimum clinical identity, emergency Guardian contacts,
   * Health record status, in-memory triage flags and health-flagged E8 Document statuses. Audits
   * `health_record.list_view` on every request.
   * @param actor admin with Health read
   * @param turnusId Turnus id
   */
  public async listByTurnus(actor: Actor, turnusId: string): Promise<TurnusHealthRecords> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const latestVersion = await this.healthForms.getLatestVersion(camp.id);
    const draft = await this.healthForms.getDraft(camp.id);
    const leadDays = draft === null ? DEFAULT_COMPLETE_BY_DAYS_BEFORE_START : draft.completeByDaysBeforeStart;
    const turnusStarted = isHealthRecordTurnusLocked(turnus.startDate, this.clock.now());
    const completeByDate = healthRecordCompleteByDate(turnus.startDate, leadDays);

    const activeRegistrations = (await this.registrations.listByTurnus(turnus.id)).filter(
      ({ erasedAt }) => erasedAt === null,
    );
    const registrationIds = activeRegistrations.map(({ id }) => id);
    const registeredParticipants = (await this.registrations.listParticipantsOf(registrationIds))
      .filter(({ status }) => status === 'registered')
      .toSorted(
        (one, other) =>
          one.lastName.localeCompare(other.lastName, 'cs') || one.firstName.localeCompare(other.firstName, 'cs'),
      );
    const participantIds = registeredParticipants.map(({ id }) => id);
    const guardiansByRegistration = await this.registrations.listGuardiansOf(registrationIds);
    const records = await this.healthRecords.listByParticipants(participantIds);
    const recordByParticipant = new Map(records.map((row) => [row.participantId, row]));
    const oddilByParticipant = camp.modules.includes('oddily')
      ? await this.loadOddilNamesForTurnus(turnus.id, participantIds)
      : new Map<string, string>();

    const healthDocTypes = (await this.documentTypes.listByCamp(camp.id)).filter((docType) =>
      healthDocumentApplies(docType, turnus.id),
    );
    const uploads = healthDocTypes.length > 0 ? await this.documentUploads.listOf(participantIds) : [];
    const newestUploadByKey = new Map<string, DocumentUploadRow>();

    for (const upload of uploads) {
      const key = `${upload.participantId}:${upload.documentTypeId}`;

      if (!newestUploadByKey.has(key)) {
        newestUploadByKey.set(key, upload);
      }
    }

    const needsCipher =
      records.length > 0 || registeredParticipants.some(({ encryptedAnswers }) => encryptedAnswers !== null);
    const cipher = needsCipher ? await this.encryption.cipher() : null;

    const campHealthLogEnabled = camp.modules.includes('campHealthLog');
    const healthIncidentSharedEmailEnabled = campHealthLogEnabled
      ? await this.campEmails.isEnabled(camp.id, 'health_incident_shared')
      : false;

    await this.audit.record(actor, {
      action: 'health_record.list_view',
      target: { type: 'turnus', id: turnus.id },
    });

    return {
      turnus: {
        id: turnus.id,
        campId: camp.id,
        campName: camp.name,
        name: turnus.name,
        startDate: turnus.startDate,
        endDate: turnus.endDate,
      },
      healthRecordEnabled: camp.modules.includes('healthRecord'),
      campHealthLogEnabled,
      healthIncidentSharedEmailEnabled,
      healthRecordPublished: latestVersion !== null,
      completeByDate,
      turnusStarted,
      healthDocumentTypes: healthDocTypes.map(({ id, name, dueDate }) => ({ id, name, dueDate })),
      participants: registeredParticipants.map((participant) => {
        const regAnswers = openStoredAnswers(cipher, participant);
        const row = recordByParticipant.get(participant.id) ?? null;
        const payload = row !== null && cipher !== null ? openHealthPayload(cipher, row) : EMPTY_HEALTH_PAYLOAD;
        const rawBirthNumber = regAnswers.birthNumber;
        const birthNumber =
          typeof rawBirthNumber === 'string' && rawBirthNumber.trim() !== '' ? rawBirthNumber.trim() : null;
        const guardians = (guardiansByRegistration.get(participant.registrationId) ?? []).map((guardian) => ({
          name: `${guardian.firstName} ${guardian.lastName}`.trim(),
          phone: guardian.phone,
        }));
        const healthDocuments: TurnusHealthDocumentSummary[] = healthDocTypes.map((docType) => {
          const newest = newestUploadByKey.get(`${participant.id}:${docType.id}`);

          return {
            documentTypeId: docType.id,
            name: docType.name,
            dueDate: docType.dueDate,
            status: newest === undefined ? 'missing' : newest.clearedAt !== null ? 'cleared' : newest.status,
            onPaper:
              newest !== undefined &&
              newest.clearedAt === null &&
              newest.status === 'approved' &&
              newest.fileId === null,
          };
        });

        return {
          participantId: participant.id,
          registrationId: participant.registrationId,
          firstName: participant.firstName,
          lastName: participant.lastName,
          birthDate: participant.birthDate,
          ageOnStart: participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
          oddil: oddilByParticipant.get(participant.id) ?? null,
          birthNumber,
          insurer: resolveClinicalInsurer(payload.answers, regAnswers),
          guardians,
          status: row?.status ?? 'not_done',
          source: row?.source ?? null,
          completedAt: row?.completedAt?.toISOString() ?? null,
          updatedAt: row?.updatedAt.toISOString() ?? null,
          flags: row === null ? EMPTY_TRIAGE_FLAGS : computeHealthTriageFlags(payload.answers, payload.medications),
          healthDocuments,
        };
      }),
    };
  }

  /**
   * Read one Participant's full clinical detail: emergency header, decrypted Health record, attachments with
   * 5-min signed download links, registration-form healthNote and health-flagged E8 documents. Audits
   * `health_record.view` on every request.
   * @param actor admin with Health read
   * @param participantId Participant id
   */
  public async getByParticipant(actor: Actor, participantId: string): Promise<AdminParticipantHealthRecordDetail> {
    const context = await this.loadParticipantContext(participantId);
    const detail = await this.buildDetail(context);

    await this.audit.record(actor, {
      action: 'health_record.view',
      target: { type: 'participant', id: context.participant.id },
    });

    return detail;
  }

  /**
   * Create, fill or directly edit a Participant's Health record as an admin, including editing an already-Filled
   * record on/after Turnus.startDate without reopening or sending any email. Audited.
   * @param actor admin with Health write
   * @param participantId Participant id
   * @param body expected version, optional target status, answers and medications
   * @throws {NotFoundException} when the Camp has not published a Health form or the Participant is unavailable
   * @throws {ConflictException} health_record_conflict when expected version is stale
   * @throws {BadRequestException} health_record_invalid when answers or medications fail validation
   */
  public async save(
    actor: Actor,
    participantId: string,
    body: SaveAdminBody,
  ): Promise<AdminParticipantHealthRecordDetail> {
    const context = await this.lockActiveParticipantContext(participantId);
    const latestVersion = this.requirePublishedVersion(context);
    const existing = await this.healthRecords.getByParticipant(context.participant.id);

    this.ensureVersionMatches(existing, body.version);

    const targetStatus = body.status ?? existing?.status ?? 'in_progress';
    const version = await this.resolveVersion(existing, latestVersion);
    const mode = targetStatus === 'filled' ? 'complete' : 'draft';
    const checked = checkHealthAnswers(
      version.definition,
      { answers: body.answers, medications: body.medications },
      { mode },
    );

    if (checked.errors.length > 0) {
      throw this.validationFailed(checked.errors);
    }

    const cipher = await this.encryption.cipher();
    const beforePayload = openHealthPayload(cipher, existing);
    const afterPayload: StoredHealthPayload = {
      answers: checked.value.answers,
      medications: checked.value.medications,
    };
    const encryptedPayload = cipher.encrypt(JSON.stringify(afterPayload));
    const now = this.clock.now();
    const completedAt = targetStatus === 'filled' ? (existing?.completedAt ?? now) : null;

    let saved: HealthRecordEntity;

    if (existing === null) {
      saved = await this.healthRecords.create({
        participantId: context.participant.id,
        formVersionId: version.id,
        status: targetStatus,
        source: 'digital',
        encryptedPayload,
        completedAt,
        updatedAt: now,
      });

      await this.audit.record(actor, {
        action: targetStatus === 'filled' ? 'health_record.complete' : 'health_record.create',
        target: { type: 'participant', id: context.participant.id },
        change: { before: null, after: auditHealthRowOf(saved) },
        encryptedFields: changedHealthEncryptedFields(EMPTY_HEALTH_PAYLOAD, afterPayload),
      });
    } else {
      const updated = await this.healthRecords.updateIfVersion(existing.id, body.version, {
        formVersionId: version.id,
        status: targetStatus,
        ...(existing.source === 'paper' && targetStatus === 'in_progress' ? { source: 'digital' as const } : {}),
        encryptedPayload,
        ...(targetStatus === 'filled' ? { encryptedReopenNote: null } : {}),
        completedAt,
        updatedAt: now,
      });

      if (updated === null) {
        throw conflict('health_record_conflict', 'The Health record was updated by someone else');
      }

      saved = updated;

      const action =
        existing.status !== 'filled' && targetStatus === 'filled' ? 'health_record.complete' : 'health_record.update';

      await this.audit.record(actor, {
        action,
        target: { type: 'participant', id: context.participant.id },
        change: { before: auditHealthRowOf(existing), after: auditHealthRowOf(saved) },
        encryptedFields: changedHealthEncryptedFields(beforePayload, afterPayload),
      });
    }

    if (targetStatus === 'filled' && existing?.status !== 'filled') {
      await this.webhooks.dispatch({
        eventType: 'health_record.completed',
        campId: context.camp.id,
        registrationId: context.registration.id,
        targetType: 'health_record',
        targetId: saved.id,
        actor: { kind: 'admin' },
        metadata: { participantId: context.participant.id, medicationCount: afterPayload.medications.length },
      });
    }

    return this.buildDetail(context);
  }

  /**
   * Mark a Participant's Health record as handed in on paper (`status = 'filled'`, `source = 'paper'`),
   * satisfying the checklist and locking Guardian online edits until reopened. Audited.
   * @param actor admin with Health write
   * @param participantId Participant id
   * @param body optional optimistic concurrency version
   * @throws {NotFoundException} when the Camp has not published a Health form or the Participant is unavailable
   * @throws {ConflictException} health_record_conflict when expected version is stale
   */
  public async markOnPaper(
    actor: Actor,
    participantId: string,
    body: MarkOnPaperBody,
  ): Promise<AdminParticipantHealthRecordDetail> {
    const context = await this.lockActiveParticipantContext(participantId);
    const latestVersion = this.requirePublishedVersion(context);
    const existing = await this.healthRecords.getByParticipant(context.participant.id);

    if (body.version !== undefined) {
      this.ensureVersionMatches(existing, body.version);
    }

    const cipher = await this.encryption.cipher();
    const now = this.clock.now();
    let saved: HealthRecordEntity;

    if (existing === null) {
      saved = await this.healthRecords.create({
        participantId: context.participant.id,
        formVersionId: latestVersion.id,
        status: 'filled',
        source: 'paper',
        encryptedPayload: cipher.encrypt(JSON.stringify(EMPTY_HEALTH_PAYLOAD)),
        completedAt: now,
        updatedAt: now,
      });
    } else {
      const updated = await this.healthRecords.updateIfVersion(existing.id, existing.version, {
        formVersionId: existing.formVersionId,
        status: 'filled',
        source: 'paper',
        encryptedPayload: existing.encryptedPayload,
        encryptedReopenNote: null,
        completedAt: existing.completedAt ?? now,
        updatedAt: now,
      });

      if (updated === null) {
        throw conflict('health_record_conflict', 'The Health record was updated by someone else');
      }

      saved = updated;
    }

    await this.audit.record(actor, {
      action: 'health_record.on_paper',
      target: { type: 'participant', id: context.participant.id },
      change: { before: existing === null ? null : auditHealthRowOf(existing), after: auditHealthRowOf(saved) },
    });

    if (existing?.status !== 'filled' || existing.source !== 'paper') {
      const existingPayload = existing === null ? EMPTY_HEALTH_PAYLOAD : openHealthPayload(cipher, existing);

      await this.webhooks.dispatch({
        eventType: 'health_record.completed',
        campId: context.camp.id,
        registrationId: context.registration.id,
        targetType: 'health_record',
        targetId: saved.id,
        actor: { kind: 'admin' },
        metadata: { participantId: context.participant.id, medicationCount: existingPayload.medications.length },
      });
    }

    return this.buildDetail(context);
  }

  /**
   * Reopen a Filled Health record (digital or paper) back to `in_progress` with `source = 'digital'`,
   * preserving existing answers, opening the checklist item again and enqueueing `health_record_reopened` to
   * both legal Guardians. Audited.
   * @param actor admin with Health write
   * @param participantId Participant id
   * @param body optional optimistic concurrency version and optional admin note for Guardians
   * @throws {ConflictException} health_record_not_filled when not currently filled, or health_record_conflict
   */
  public async reopen(
    actor: Actor,
    participantId: string,
    body: ReopenBody,
  ): Promise<AdminParticipantHealthRecordDetail> {
    const context = await this.lockActiveParticipantContext(participantId);
    this.requirePublishedVersion(context);
    const existing = await this.healthRecords.getByParticipant(context.participant.id);

    if (existing === null || existing.status !== 'filled') {
      throw conflict('health_record_not_filled', 'Only a filled Health record can be reopened');
    }

    if (body.version !== undefined) {
      this.ensureVersionMatches(existing, body.version);
    }

    const note = body.note ?? null;
    const encryptedReopenNote = note === null ? null : (await this.encryption.cipher()).encrypt(note);
    const now = this.clock.now();
    // Keep existing.formVersionId so reads and saves project prior answers onto the latest published version
    // cleanly if the Camp changed its Health form since completion.
    const updated = await this.healthRecords.updateIfVersion(existing.id, existing.version, {
      formVersionId: existing.formVersionId,
      status: 'in_progress',
      source: 'digital',
      encryptedPayload: existing.encryptedPayload,
      encryptedReopenNote,
      completedAt: null,
      updatedAt: now,
    });

    if (updated === null) {
      throw conflict('health_record_conflict', 'The Health record was updated by someone else');
    }

    await this.audit.record(actor, {
      action: 'health_record.reopen',
      target: { type: 'participant', id: context.participant.id },
      change: {
        before: auditHealthRowOf(existing),
        after: { ...auditHealthRowOf(updated), hasNote: note !== null },
      },
    });

    const guardians = await this.registrations.listGuardians(context.registration.id);

    guardians.forEach((_, index) => {
      this.jobs.enqueue(sendHealthRecordReopenedJob, {
        participantId: context.participant.id,
        guardian: index + 1,
      });
    });

    await this.webhooks.dispatch({
      eventType: 'health_record.reopened',
      campId: context.camp.id,
      registrationId: context.registration.id,
      targetType: 'health_record',
      targetId: updated.id,
      actor: { kind: 'admin' },
      metadata: { participantId: context.participant.id },
    });

    return this.buildDetail(context);
  }

  /**
   * Upload an encrypted medical attachment onto a Participant's Health record as an admin, lazily creating the
   * Health record row if needed. Works even on/after Turnus.startDate. Audited.
   * @param actor admin with Health write
   * @param participantId Participant id
   * @param upload uploaded file
   * @param body optional encrypted label
   * @throws {ConflictException} health_record_attachments_disabled or health_record_attachments_limit
   */
  public async uploadAttachment(
    actor: Actor,
    participantId: string,
    upload: FileUpload,
    body: UploadAttachmentBody,
  ): Promise<AdminUploadedHealthRecordAttachment> {
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin may upload an admin Health record attachment');
    }

    // Pre-check before storing ciphertext so a refused upload writes no object; re-checked under locks below.
    const preContext = await this.loadParticipantContext(participantId);

    if (preContext.participant.status !== 'registered') {
      throw new NotFoundException();
    }

    const preLatest = this.requirePublishedVersion(preContext);
    const preExisting = await this.healthRecords.getByParticipant(preContext.participant.id);
    const preVersion = await this.resolveVersion(preExisting, preLatest);

    this.ensureAttachmentsEnabled(preVersion.definition);

    if (preExisting !== null) {
      await this.ensureUnderAttachmentLimit(preExisting.id);
    }

    const fileId = await this.files.store(upload, HEALTH_ATTACHMENT_LIMITS);
    const context = await this.lockActiveParticipantContext(participantId);
    const latestVersion = this.requirePublishedVersion(context);
    let record = await this.healthRecords.getByParticipant(context.participant.id);
    const version = await this.resolveVersion(record, latestVersion);

    this.ensureAttachmentsEnabled(version.definition);

    const cipher = await this.encryption.cipher();
    const now = this.clock.now();

    if (record === null) {
      record = await this.healthRecords.create({
        participantId: context.participant.id,
        formVersionId: version.id,
        status: 'in_progress',
        source: 'digital',
        encryptedPayload: cipher.encrypt(JSON.stringify(EMPTY_HEALTH_PAYLOAD)),
        completedAt: null,
        updatedAt: now,
      });

      await this.audit.record(actor, {
        action: 'health_record.create',
        target: { type: 'participant', id: context.participant.id },
        change: { before: null, after: auditHealthRowOf(record) },
      });
    } else {
      await this.ensureUnderAttachmentLimit(record.id);
    }

    const label = body.label ?? null;
    const attachment = await this.healthRecords.createAttachment({
      healthRecordId: record.id,
      fileId,
      encryptedLabel: label === null ? null : cipher.encrypt(label),
      uploadedAt: now,
      uploadedByActor: `${actor.kind}:${actor.identity}`,
    });

    await this.audit.record(actor, {
      action: 'health_record.attachment_add',
      target: { type: 'participant', id: context.participant.id },
      change: { before: null, after: { version: record.version } },
      encryptedFields: ['attachment'],
    });

    const info = (await this.files.describe([fileId])).get(fileId);

    if (info === undefined || !isHealthAttachmentContentType(info.contentType)) {
      throw new Error('The uploaded attachment file could not be read back');
    }

    const download = await this.files.link(fileId);

    return {
      attachment: {
        id: attachment.id,
        fileName: info.name,
        contentType: info.contentType,
        size: info.size,
        label,
        uploadedAt: attachment.uploadedAt.toISOString(),
        download,
      },
      version: record.version,
      status: record.status,
    };
  }

  /**
   * Delete a medical attachment row and its encrypted stored file object as an admin. Works even on/after
   * Turnus.startDate. Audited.
   * @param actor admin with Health write
   * @param params Participant and attachment ids
   * @throws {NotFoundException} when the attachment does not exist on the Participant's Health record
   */
  public async removeAttachment(actor: Actor, params: AdminHealthAttachmentParams): Promise<void> {
    const context = await this.lockActiveParticipantContext(params.participantId);
    const record = await this.healthRecords.getByParticipant(context.participant.id);

    if (record === null) {
      throw new NotFoundException();
    }

    const removed = await this.healthRecords.removeAttachment(record.id, params.attachmentId);

    if (removed === null) {
      throw new NotFoundException();
    }

    await this.files.remove(removed.fileId);
    await this.audit.record(actor, {
      action: 'health_record.attachment_remove',
      target: { type: 'participant', id: context.participant.id },
      change: { before: { version: record.version }, after: null },
      encryptedFields: ['attachment'],
    });
  }

  /**
   * Send the `health_record_reopened` email to one legal guardian from the background job, decrypting the
   * optional admin note from the Health record row inside the Organisation's unit of work and respecting the
   * Camp's email switch.
   * @param participantId Participant id
   * @param guardian guardian position, 1 or 2
   */
  public async sendReopenedEmail(participantId: string, guardian: number): Promise<void> {
    const participant = await this.registrations.getParticipantOrThrow(participantId);
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null || participant.status !== 'registered') {
      return;
    }

    const record = await this.healthRecords.getByParticipant(participant.id);

    // If a guardian already completed the record again before a retry ran, send nothing stale.
    if (record === null || record.status !== 'in_progress') {
      return;
    }

    const recipient = (await this.registrations.listGuardians(registration.id))[guardian - 1];

    if (recipient === undefined) {
      return;
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const note =
      record.encryptedReopenNote === null ? null : (await this.encryption.cipher()).decrypt(record.encryptedReopenNote);

    await this.campEmails.send(turnus.campId, 'health_record_reopened', {
      values: { deti: `${participant.firstName} ${participant.lastName}`, turnus: turnus.name },
      to: [recipient.email],
      actionHref: `${this.scheme}://${organisation.subdomain}.${this.domain}/portal/${registration.id}/zdravotni-list`,
      details: note === null ? undefined : createElement(ReopenNoteBlock, { note }),
    });
  }

  /**
   * Load the Participant, Registration, Turnus, Camp and latest published Health form version for a live
   * (non-erased) Registration.
   * @param participantId Participant id
   * @throws {NotFoundException} when the Participant is missing or its Registration was erased
   */
  private async loadParticipantContext(participantId: string): Promise<LoadedParticipantContext> {
    const participant = await this.registrations.getParticipantOrThrow(participantId);
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const latestVersion = await this.healthForms.getLatestVersion(camp.id);
    const draft = await this.healthForms.getDraft(camp.id);
    const leadDays = draft === null ? DEFAULT_COMPLETE_BY_DAYS_BEFORE_START : draft.completeByDaysBeforeStart;

    return {
      participant,
      registration,
      turnus,
      camp,
      latestVersion,
      completeByDate: healthRecordCompleteByDate(turnus.startDate, leadDays),
      turnusStarted: isHealthRecordTurnusLocked(turnus.startDate, this.clock.now()),
    };
  }

  /**
   * Lock the Participant and its Registration in order and confirm the Participant is still Registered.
   * @param participantId Participant id
   * @throws {NotFoundException} when the Participant is Cancelled or its Registration was erased
   */
  private async lockActiveParticipantContext(participantId: string): Promise<LoadedParticipantContext> {
    const initial = await this.registrations.getParticipantOrThrow(participantId);

    await this.registrations.lockByIdOrThrow(initial.registrationId);
    const lockedParticipant = await this.registrations.lockParticipantOrThrow(participantId);

    if (lockedParticipant.status !== 'registered') {
      throw new NotFoundException();
    }

    const context = await this.loadParticipantContext(participantId);

    return { ...context, participant: lockedParticipant };
  }

  /**
   * Require a published Health record form version for mutations that create or edit a Health record.
   * @param context loaded Participant context
   * @throws {NotFoundException} when the Camp has never published a Health record form version
   */
  private requirePublishedVersion(context: LoadedParticipantContext): HealthFormVersionEntity {
    if (context.latestVersion === null) {
      throw new NotFoundException();
    }

    return context.latestVersion;
  }

  /**
   * Resolve which Health record form version applies: filled records stay on their completed version, while
   * not_done and in_progress records load the Camp's latest published version.
   * @param record existing Health record, if any
   * @param latestVersion Camp's latest published version
   */
  private async resolveVersion(
    record: HealthRecordEntity | null,
    latestVersion: HealthFormVersionEntity,
  ): Promise<HealthFormVersionEntity> {
    if (record !== null && record.status === 'filled' && record.formVersionId !== latestVersion.id) {
      return this.healthForms.getVersionByIdOrThrow(record.formVersionId);
    }

    return latestVersion;
  }

  /**
   * Enforce optimistic concurrency against the caller's expected version (0 before creation).
   * @param record existing Health record, if any
   * @param expectedVersion version the caller sent
   * @throws {ConflictException} health_record_conflict
   */
  private ensureVersionMatches(record: HealthRecordEntity | null, expectedVersion: number): void {
    const currentVersion = record?.version ?? 0;

    if (currentVersion !== expectedVersion) {
      throw conflict('health_record_conflict', 'The Health record was updated by someone else');
    }
  }

  /**
   * Refuse attachment upload when the Health form definition disables attachments.
   * @param definition active Health form definition
   * @throws {ConflictException} health_record_attachments_disabled
   */
  private ensureAttachmentsEnabled(definition: HealthFormDefinition): void {
    if (definition.attachments === 'off') {
      throw conflict('health_record_attachments_disabled', 'Medical attachments are disabled for this Camp');
    }
  }

  /**
   * Refuse attachment upload once a Participant reaches HEALTH_ATTACHMENT_MAX_COUNT.
   * @param healthRecordId Health record id
   * @throws {ConflictException} health_record_attachments_limit
   */
  private async ensureUnderAttachmentLimit(healthRecordId: string): Promise<void> {
    if ((await this.healthRecords.countAttachments(healthRecordId)) >= HEALTH_ATTACHMENT_MAX_COUNT) {
      throw conflict('health_record_attachments_limit', 'The maximum number of attachments has been reached');
    }
  }

  /**
   * Build a 400 validation exception carrying per-field error codes for the admin UI.
   * @param errors validation errors from checkHealthAnswers
   */
  private validationFailed(
    errors: readonly {
      readonly path: readonly (string | number)[];
      readonly code: string;
      readonly params?: Readonly<Record<string, number>>;
    }[],
  ): BadRequestException {
    const code: HealthRecordErrorCode = 'health_record_invalid';
    const fields: FieldError[] = errors.map(({ path, code: errorCode, params }) => ({
      path: [...path],
      code: errorCode,
      params,
    }));

    return new BadRequestException({ code, message: 'The Health record answers are invalid', fields });
  }

  /**
   * Assemble the full clinical detail response for a Participant without writing an audit entry.
   * @param context loaded Participant context
   */
  private async buildDetail(context: LoadedParticipantContext): Promise<AdminParticipantHealthRecordDetail> {
    const { participant, registration, turnus, camp, latestVersion } = context;
    const row = await this.healthRecords.getByParticipant(participant.id);
    const attachments = row === null ? [] : await this.healthRecords.listAttachments(row.id);
    const needsCipher = row !== null || participant.encryptedAnswers !== null;
    const cipher = needsCipher ? await this.encryption.cipher() : null;
    const regAnswers = openStoredAnswers(cipher, participant);
    const rawBirthNumber = regAnswers.birthNumber;
    const birthNumber =
      typeof rawBirthNumber === 'string' && rawBirthNumber.trim() !== '' ? rawBirthNumber.trim() : null;
    const guardians = (await this.registrations.listGuardians(registration.id)).map((guardian) => ({
      name: `${guardian.firstName} ${guardian.lastName}`.trim(),
      phone: guardian.phone,
    }));

    const regVersion = await this.registrationForms.getVersionByIdOrThrow(registration.formVersionId);
    const publishedRegForms = (await this.registrationForms.listPublished(camp.id)).map(({ definition }) => definition);
    const { healthNote, otherAnswers } = extractRegistrationHealthAnswers(
      regAnswers,
      regVersion.definition,
      publishedRegForms,
    );

    const healthDocTypes = (await this.documentTypes.listByCamp(camp.id)).filter((docType) =>
      healthDocumentApplies(docType, turnus.id),
    );
    const uploads = healthDocTypes.length > 0 ? await this.documentUploads.listOf([participant.id]) : [];
    const uploadsByType = Map.groupBy(uploads, ({ documentTypeId }) => documentTypeId);
    const healthDocuments: AdminHealthDocumentRequirement[] = healthDocTypes.map((docType) => ({
      documentTypeId: docType.id,
      name: docType.name,
      dueDate: docType.dueDate,
      uploads: (uploadsByType.get(docType.id) ?? []).map(shownHealthUpload),
    }));

    let recordData: AdminHealthRecordData | null = null;
    let healthAnswers: Answers = {};

    if (latestVersion !== null) {
      const version = await this.resolveVersion(row, latestVersion);
      const rawPayload = row !== null && cipher !== null ? openHealthPayload(cipher, row) : EMPTY_HEALTH_PAYLOAD;
      const payload =
        row !== null && row.formVersionId !== version.id
          ? projectHealthPayloadToDefinition(rawPayload, version.definition)
          : rawPayload;

      healthAnswers = payload.answers;

      const fileIds = attachments.map(({ fileId }) => fileId);
      const [fileInfo, fileLinks] =
        fileIds.length > 0
          ? await Promise.all([this.files.describe(fileIds), this.files.links(fileIds)])
          : [
              new Map<string, { readonly name: string; readonly contentType: string; readonly size: number }>(),
              new Map<string, FileLink>(),
            ];
      const shownAttachments: AdminHealthRecordAttachment[] = attachments.flatMap(
        (attachment: HealthRecordAttachmentEntity) => {
          const info = fileInfo.get(attachment.fileId);
          const download = fileLinks.get(attachment.fileId);

          if (info === undefined || download === undefined || !isHealthAttachmentContentType(info.contentType)) {
            return [];
          }

          return [
            {
              id: attachment.id,
              fileName: info.name,
              contentType: info.contentType,
              size: info.size,
              label:
                attachment.encryptedLabel === null || cipher === null
                  ? null
                  : cipher.decrypt(attachment.encryptedLabel),
              uploadedAt: attachment.uploadedAt.toISOString(),
              download,
            },
          ];
        },
      );

      recordData = {
        status: row?.status ?? 'not_done',
        source: row?.source ?? null,
        version: row?.version ?? 0,
        formVersionId: version.id,
        formVersion: version.version,
        definition: version.definition,
        answers: payload.answers,
        medications: payload.medications,
        attachments: shownAttachments,
        completedAt: row?.completedAt?.toISOString() ?? null,
        updatedAt: row?.updatedAt.toISOString() ?? null,
        flags: row === null ? EMPTY_TRIAGE_FLAGS : computeHealthTriageFlags(payload.answers, payload.medications),
      };
    }

    const reopenEmailEnabled = await this.campEmails.isEnabled(camp.id, 'health_record_reopened');
    const oddilByParticipant = camp.modules.includes('oddily')
      ? await this.loadOddilNamesForTurnus(turnus.id, [participant.id])
      : new Map<string, string>();

    return {
      participant: {
        id: participant.id,
        registrationId: participant.registrationId,
        firstName: participant.firstName,
        lastName: participant.lastName,
        birthDate: participant.birthDate,
        ageOnStart: participant.birthDate === null ? null : ageOnStart(participant.birthDate, turnus.startDate),
        status: participant.status,
        oddil: oddilByParticipant.get(participant.id) ?? null,
        birthNumber,
        insurer: resolveClinicalInsurer(healthAnswers, regAnswers),
        guardians,
      },
      turnus: {
        id: turnus.id,
        campId: camp.id,
        campName: camp.name,
        name: turnus.name,
        startDate: turnus.startDate,
        endDate: turnus.endDate,
      },
      healthRecordEnabled: camp.modules.includes('healthRecord'),
      campHealthLogEnabled: camp.modules.includes('campHealthLog'),
      healthRecordPublished: latestVersion !== null,
      completeByDate: context.completeByDate,
      turnusStarted: context.turnusStarted,
      record: recordData,
      registrationHealthNote: healthNote,
      registrationHealthAnswers: otherAnswers,
      healthDocuments,
      reopenEmailEnabled,
    };
  }

  /**
   * Resolve each Participant's Oddíl name in a Turnus when Oddíly is enabled.
   * @param turnusId Turnus id
   * @param participantIds Participant ids
   */
  private async loadOddilNamesForTurnus(
    turnusId: string,
    participantIds: readonly string[],
  ): Promise<Map<string, string>> {
    if (participantIds.length === 0) {
      return new Map();
    }

    const oddilyList = await this.oddily.listByTurnus(turnusId);

    if (oddilyList.length === 0) {
      return new Map();
    }

    const nameById = new Map(oddilyList.map((oddil) => [oddil.id, oddil.name]));
    const assignments = await this.oddily.listAssignmentsOf(participantIds);
    const result = new Map<string, string>();

    for (const [participantId, oddilId] of assignments) {
      const name = nameById.get(oddilId);

      if (name !== undefined) {
        result.set(participantId, name);
      }
    }

    return result;
  }
}
