import { isDeepStrictEqual } from 'node:util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

import type { FileLink } from '@repo/schema/files';
import { answerValueSchema, type AnswerValue } from '@repo/schema/form-engine';
import {
  checkHealthAnswers,
  DEFAULT_COMPLETE_BY_DAYS_BEFORE_START,
  HEALTH_ATTACHMENT_CONTENT_TYPES,
  HEALTH_ATTACHMENT_MAX_BYTES,
  HEALTH_ATTACHMENT_MAX_COUNT,
  healthFormFields,
  healthMedicationSchema,
  healthRecordCompleteByDate,
  isHealthAttachmentContentType,
  isHealthRecordTurnusLocked,
  type completeGuardianHealthRecordEndpoint,
  type GuardianHealthAttachmentParams,
  type GuardianHealthRecordDetail,
  type GuardianHealthRecordParams,
  type GuardianHealthRecords,
  type GuardianParticipantHealthRecord,
  type HealthFormDefinition,
  type HealthMedication,
  type HealthRecordAttachment,
  type HealthRecordErrorCode,
  type HealthRecordLockReason,
  type saveGuardianHealthRecordEndpoint,
  type UploadedHealthRecordAttachment,
  type uploadHealthRecordAttachmentEndpoint,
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
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { RateLimiter, type RequestLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import type { CampEntity } from '../../../../repositories/camps/camp/camp.entity.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import type { HealthFormVersionEntity } from '../../../../repositories/health/health-form/health-form.entity.ts';
import { HealthFormRepository } from '../../../../repositories/health/health-form/health-form.repository.ts';
import type {
  HealthRecordAttachmentEntity,
  HealthRecordEntity,
} from '../../../../repositories/health/health-record/health-record.entity.ts';
import { HealthRecordRepository } from '../../../../repositories/health/health-record/health-record.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import type { RegistrationEntity } from '../../../../repositories/registrations/registration/registration.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { campContactOf } from '../../../camps/camp/camp-contact.ts';

interface StoredHealthPayload {
  readonly answers: Record<string, AnswerValue>;
  readonly medications: HealthMedication[];
}

interface HealthRecordContext {
  readonly registration: RegistrationEntity;
  readonly turnus: TurnusEntity;
  readonly camp: CampEntity;
  readonly latestVersion: HealthFormVersionEntity;
  readonly completeByDate: string | null;
  readonly turnusStarted: boolean;
  readonly participants: readonly ParticipantEntity[];
}

type SaveBody = EndpointBody<typeof saveGuardianHealthRecordEndpoint>;
type CompleteBody = EndpointBody<typeof completeGuardianHealthRecordEndpoint>;
type UploadAttachmentBody = EndpointBody<typeof uploadHealthRecordAttachmentEndpoint>;

const ATTACHMENT_LIMITS = {
  allow: HEALTH_ATTACHMENT_CONTENT_TYPES,
  maxBytes: HEALTH_ATTACHMENT_MAX_BYTES,
};

const EMPTY_PAYLOAD: StoredHealthPayload = { answers: {}, medications: [] };

const storedHealthPayloadSchema = z.object({
  answers: z.record(z.string(), answerValueSchema).default({}),
  medications: z
    .array(
      healthMedicationSchema.extend({
        purpose: z.string().nullable().default(null),
      }),
    )
    .default([]),
});

type GuardianActor = Extract<Actor, { readonly identity: string }> & { readonly kind: 'guardian' };

/**
 * Guard against non-guardian actors reaching guardian-only service methods.
 * @param actor the request actor
 */
function requireGuardianActor(actor: Actor): GuardianActor {
  if (actor.kind !== 'guardian') {
    throw new Error('Only a guardian may access guardian Health record flows');
  }

  return { ...actor, kind: 'guardian' };
}

/**
 * Shape non-sensitive metadata of a Health record row for the audit log, never including ciphertext or answers.
 * @param row the stored Health record
 */
function auditRowOf(row: HealthRecordEntity) {
  return {
    status: row.status,
    source: row.source,
    version: row.version,
    completedAt: row.completedAt,
  };
}

/**
 * Name every encrypted field whose plaintext value changed between two payloads, never logging values.
 * @param before prior payload
 * @param after next payload
 */
function changedEncryptedFields(before: StoredHealthPayload, after: StoredHealthPayload): string[] {
  const keys = new Set([...Object.keys(before.answers), ...Object.keys(after.answers)]);
  const changed: string[] = [];

  for (const key of keys) {
    if (!isDeepStrictEqual(before.answers[key], after.answers[key])) {
      changed.push(key);
    }
  }

  if (!isDeepStrictEqual(before.medications, after.medications)) {
    changed.push('medications');
  }

  return changed;
}

/**
 * Decrypt a Health record's sealed JSON payload.
 * @param cipher Organisation cipher
 * @param record stored Health record, or null for an uncreated record
 */
function openPayload(cipher: OrganisationCipher, record: HealthRecordEntity | null): StoredHealthPayload {
  if (record === null) {
    return EMPTY_PAYLOAD;
  }

  return storedHealthPayloadSchema.parse(JSON.parse(cipher.decrypt(record.encryptedPayload)));
}

/**
 * Filter a payload to keys present in a target Health form version, used when an In progress record upgrades to
 * a newer published version that removed fields or disabled medications.
 * @param payload decrypted prior payload
 * @param definition target form definition
 */
function projectToDefinition(payload: StoredHealthPayload, definition: HealthFormDefinition): StoredHealthPayload {
  const active = new Set(healthFormFields(definition).map(({ key }) => key));
  const answers = Object.fromEntries(Object.entries(payload.answers).filter(([key]) => active.has(key)));
  const medications = definition.medications === 'off' ? [] : payload.medications;

  return { answers, medications };
}

/**
 * Determine whether a Participant's Health record is locked for Guardian mutations and why.
 * @param turnusStarted whether Turnus.startDate 00:00 Europe/Prague has been reached
 * @param record existing Health record row, if any
 */
function lockReasonOf(turnusStarted: boolean, record: HealthRecordEntity | null): HealthRecordLockReason | null {
  if (turnusStarted) {
    return 'turnus_started';
  }

  if (record?.source === 'paper') {
    return 'paper';
  }

  return null;
}

function forbidden(code: HealthRecordErrorCode, message: string): ForbiddenException {
  return new ForbiddenException({ code, message });
}

function conflict(code: HealthRecordErrorCode, message: string): ConflictException {
  return new ConflictException({ code, message });
}

// Encrypted Health records in the Guardian portal: strictly for registration_guardians (never access emails),
// editable until Turnus.startDate 00:00 Europe/Prague (unless handed in on paper), with lazy row creation and
// optimistic concurrency.
@Injectable()
export class GuardianHealthRecordService {
  private readonly limit: RequestLimit;

  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly healthForms: HealthFormRepository,
    private readonly healthRecords: HealthRecordRepository,
    private readonly files: FileService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly rateLimiter: RateLimiter,
    private readonly unitOfWork: UnitOfWork,
    config: ConfigService<Env, true>,
  ) {
    this.limit = config.get('requestLimits', { infer: true }).guardianAction;
  }

  /**
   * List the Health records of all Registered Participants of a guardian's Registration. Never creates rows.
   * @param email signed-in guardian's email
   * @param registrationId Registration id
   */
  public async list(email: string, registrationId: string): Promise<GuardianHealthRecords> {
    const context = await this.loadContext(email, registrationId);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const contact = campContactOf(context.camp, organisation);
    const participantIds = context.participants.map(({ id }) => id);
    const records = await this.healthRecords.listByParticipants(participantIds);
    const recordByParticipant = new Map(records.map((row) => [row.participantId, row]));
    const attachments = await this.healthRecords.listAttachmentsOf(records.map(({ id }) => id));
    const attachmentsByRecord = Map.groupBy(attachments, ({ healthRecordId }) => healthRecordId);
    const filledVersionIds = [
      ...new Set(
        records
          .filter((row) => row.status === 'filled' && row.formVersionId !== context.latestVersion.id)
          .map(({ formVersionId }) => formVersionId),
      ),
    ];
    const versionsById = new Map<string, HealthFormVersionEntity>([
      [context.latestVersion.id, context.latestVersion],
      ...(await this.healthForms.listVersionsByIds(filledVersionIds)).map(
        (version): [string, HealthFormVersionEntity] => [version.id, version],
      ),
    ]);
    const cipher = records.length > 0 ? await this.encryption.cipher() : null;
    const fileInfo =
      attachments.length > 0 ? await this.files.describe(attachments.map(({ fileId }) => fileId)) : new Map();

    return {
      registrationId: context.registration.id,
      campName: context.camp.name,
      contactEmail: contact.contactEmail,
      contactPhone: contact.contactPhone,
      turnusStartDate: context.turnus.startDate,
      completeByDate: context.completeByDate,
      turnusStarted: context.turnusStarted,
      participants: context.participants.map((participant) => {
        const row = recordByParticipant.get(participant.id) ?? null;
        const version =
          row !== null && row.status === 'filled'
            ? (versionsById.get(row.formVersionId) ?? context.latestVersion)
            : context.latestVersion;

        return this.presentParticipant(
          participant,
          row,
          version,
          row === null ? [] : (attachmentsByRecord.get(row.id) ?? []),
          context.turnusStarted,
          cipher,
          fileInfo,
        );
      }),
    };
  }

  /**
   * Read one Registered Participant's Health record for a guardian. Never creates a row.
   * @param email signed-in guardian's email
   * @param params Registration and Participant ids
   */
  public async get(email: string, params: GuardianHealthRecordParams): Promise<GuardianHealthRecordDetail> {
    const context = await this.loadContext(email, params.registrationId);
    const participant = this.findParticipantOrThrow(context, params.participantId);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const contact = campContactOf(context.camp, organisation);
    const row = await this.healthRecords.getByParticipant(participant.id);
    const version = await this.resolveVersion(row, context.latestVersion);
    const attachments = row === null ? [] : await this.healthRecords.listAttachments(row.id);
    const cipher = row !== null ? await this.encryption.cipher() : null;
    const fileInfo =
      attachments.length > 0 ? await this.files.describe(attachments.map(({ fileId }) => fileId)) : new Map();

    return {
      registrationId: context.registration.id,
      campName: context.camp.name,
      contactEmail: contact.contactEmail,
      contactPhone: contact.contactPhone,
      turnusStartDate: context.turnus.startDate,
      completeByDate: context.completeByDate,
      turnusStarted: context.turnusStarted,
      record: this.presentParticipant(participant, row, version, attachments, context.turnusStarted, cipher, fileInfo),
    };
  }

  /**
   * Save a draft (creating lazily on first save) or update an already-filled digital Health record, enforcing
   * optimistic concurrency, Turnus-start/paper lock and encryption. Audited.
   * @param actor signed-in guardian
   * @param params Registration and Participant ids
   * @param body expected version, answers and medications
   * @throws {ForbiddenException} health_record_locked when locked by Turnus start or paper source
   * @throws {ConflictException} health_record_conflict when expected version is stale
   * @throws {BadRequestException} health_record_invalid when answers or medication rows fail validation
   */
  public async save(
    actor: Actor,
    params: GuardianHealthRecordParams,
    body: SaveBody,
  ): Promise<GuardianParticipantHealthRecord> {
    const guardian = requireGuardianActor(actor);

    // Authorize before taking the row lock so another family or access email can never stall this Registration.
    await this.ensureGuardianRegistration(guardian.identity, params.registrationId);

    // Lock Registration and Participant so erasure, cancellation or simultaneous guardian saves serialize.
    await this.registrations.lockById(params.registrationId);
    const context = await this.loadContext(guardian.identity, params.registrationId);
    const participant = this.findParticipantOrThrow(context, params.participantId);
    const lockedParticipant = await this.registrations.lockParticipantOrThrow(participant.id);

    if (lockedParticipant.status !== 'registered') {
      throw new NotFoundException();
    }

    const existing = await this.healthRecords.getByParticipant(participant.id);

    this.ensureMutable(context.turnusStarted, existing);
    this.ensureVersionMatches(existing, body.version);

    const version = await this.resolveVersion(existing, context.latestVersion);
    // An already-filled record stays filled and therefore must continue satisfying all required fields.
    const mode = existing?.status === 'filled' ? 'complete' : 'draft';
    const checked = checkHealthAnswers(
      version.definition,
      { answers: body.answers, medications: body.medications },
      { mode },
    );

    if (checked.errors.length > 0) {
      throw this.validationFailed(checked.errors);
    }

    const cipher = await this.encryption.cipher();
    const beforePayload = openPayload(cipher, existing);
    const afterPayload: StoredHealthPayload = {
      answers: checked.value.answers,
      medications: checked.value.medications,
    };
    const encryptedPayload = cipher.encrypt(JSON.stringify(afterPayload));
    const now = this.clock.now();

    let saved: HealthRecordEntity;

    if (existing === null) {
      saved = await this.healthRecords.create({
        participantId: participant.id,
        formVersionId: version.id,
        status: 'in_progress',
        source: 'digital',
        encryptedPayload,
        completedAt: null,
        updatedAt: now,
      });

      await this.audit.record(guardian, {
        action: 'health_record.create',
        target: { type: 'participant', id: participant.id },
        change: { before: null, after: auditRowOf(saved) },
        encryptedFields: changedEncryptedFields(EMPTY_PAYLOAD, afterPayload),
      });
    } else {
      const updated = await this.healthRecords.updateIfVersion(existing.id, body.version, {
        formVersionId: version.id,
        status: existing.status,
        encryptedPayload,
        completedAt: existing.completedAt,
        updatedAt: now,
      });

      if (updated === null) {
        throw conflict('health_record_conflict', 'The Health record was updated by someone else');
      }

      saved = updated;

      await this.audit.record(guardian, {
        action: 'health_record.update',
        target: { type: 'participant', id: participant.id },
        change: { before: auditRowOf(existing), after: auditRowOf(saved) },
        encryptedFields: changedEncryptedFields(beforePayload, afterPayload),
      });
    }

    const attachments = await this.healthRecords.listAttachments(saved.id);
    const fileInfo =
      attachments.length > 0 ? await this.files.describe(attachments.map(({ fileId }) => fileId)) : new Map();

    return this.presentParticipant(participant, saved, version, attachments, context.turnusStarted, cipher, fileInfo);
  }

  /**
   * Validate all required fields and medications and mark the Participant's Health record filled, creating it
   * lazily if needed. Audited.
   * @param actor signed-in guardian
   * @param params Registration and Participant ids
   * @param body expected version and optional answers/medications to save atomically
   * @throws {ForbiddenException} health_record_locked when locked by Turnus start or paper source
   * @throws {ConflictException} health_record_conflict when expected version is stale
   * @throws {BadRequestException} health_record_invalid when required fields or medications are invalid
   */
  public async complete(
    actor: Actor,
    params: GuardianHealthRecordParams,
    body: CompleteBody,
  ): Promise<GuardianParticipantHealthRecord> {
    const guardian = requireGuardianActor(actor);

    await this.ensureGuardianRegistration(guardian.identity, params.registrationId);
    await this.registrations.lockById(params.registrationId);
    const context = await this.loadContext(guardian.identity, params.registrationId);
    const participant = this.findParticipantOrThrow(context, params.participantId);
    const lockedParticipant = await this.registrations.lockParticipantOrThrow(participant.id);

    if (lockedParticipant.status !== 'registered') {
      throw new NotFoundException();
    }

    const existing = await this.healthRecords.getByParticipant(participant.id);

    this.ensureMutable(context.turnusStarted, existing);
    this.ensureVersionMatches(existing, body.version);

    const version = await this.resolveVersion(existing, context.latestVersion);
    const cipher = await this.encryption.cipher();
    const beforePayload = openPayload(cipher, existing);
    const basePayload =
      existing !== null && existing.formVersionId !== version.id
        ? projectToDefinition(beforePayload, version.definition)
        : beforePayload;
    const candidateAnswers = body.answers ?? basePayload.answers;
    const candidateMedications = body.medications ?? basePayload.medications;
    const checked = checkHealthAnswers(
      version.definition,
      { answers: candidateAnswers, medications: candidateMedications },
      { mode: 'complete' },
    );

    if (checked.errors.length > 0) {
      throw this.validationFailed(checked.errors);
    }

    const afterPayload: StoredHealthPayload = {
      answers: checked.value.answers,
      medications: checked.value.medications,
    };
    const encryptedPayload = cipher.encrypt(JSON.stringify(afterPayload));
    const now = this.clock.now();
    const completedAt = existing?.completedAt ?? now;

    let saved: HealthRecordEntity;

    if (existing === null) {
      saved = await this.healthRecords.create({
        participantId: participant.id,
        formVersionId: version.id,
        status: 'filled',
        source: 'digital',
        encryptedPayload,
        completedAt,
        updatedAt: now,
      });
    } else {
      const updated = await this.healthRecords.updateIfVersion(existing.id, body.version, {
        formVersionId: version.id,
        status: 'filled',
        encryptedPayload,
        completedAt,
        updatedAt: now,
      });

      if (updated === null) {
        throw conflict('health_record_conflict', 'The Health record was updated by someone else');
      }

      saved = updated;
    }

    await this.audit.record(guardian, {
      action: 'health_record.complete',
      target: { type: 'participant', id: participant.id },
      change: { before: existing === null ? null : auditRowOf(existing), after: auditRowOf(saved) },
      encryptedFields: changedEncryptedFields(beforePayload, afterPayload),
    });

    const attachments = await this.healthRecords.listAttachments(saved.id);
    const fileInfo =
      attachments.length > 0 ? await this.files.describe(attachments.map(({ fileId }) => fileId)) : new Map();

    return this.presentParticipant(participant, saved, version, attachments, context.turnusStarted, cipher, fileInfo);
  }

  /**
   * Upload an encrypted medical attachment (PDF, JPG, PNG, WebP, max 10 MiB, max 10 per Participant) with an
   * optional encrypted label, lazily creating the Health record row on first upload. Audited.
   * @param actor signed-in guardian
   * @param params Registration and Participant ids
   * @param upload uploaded file
   * @param body optional label
   * @throws {ForbiddenException} health_record_locked when locked by Turnus start or paper source
   * @throws {ConflictException} health_record_attachments_disabled or health_record_attachments_limit
   */
  public async uploadAttachment(
    actor: Actor,
    params: GuardianHealthRecordParams,
    upload: FileUpload,
    body: UploadAttachmentBody,
  ): Promise<UploadedHealthRecordAttachment> {
    const guardian = requireGuardianActor(actor);

    await this.rateLimiter.admit(this.limit, { ipAddress: guardian.ipAddress, target: guardian.identity });

    // Pre-check before storing the object so a refused upload costs no storage; re-checked under locks below.
    const preContext = await this.loadContext(guardian.identity, params.registrationId);
    const preParticipant = this.findParticipantOrThrow(preContext, params.participantId);
    const preExisting = await this.healthRecords.getByParticipant(preParticipant.id);

    this.ensureMutable(preContext.turnusStarted, preExisting);
    const preVersion = await this.resolveVersion(preExisting, preContext.latestVersion);
    this.ensureAttachmentsEnabled(preVersion.definition);

    if (preExisting !== null) {
      await this.ensureUnderAttachmentLimit(preExisting.id);
    }

    const fileId = await this.files.store(upload, ATTACHMENT_LIMITS);

    await this.registrations.lockById(params.registrationId);
    const context = await this.loadContext(guardian.identity, params.registrationId);
    const participant = this.findParticipantOrThrow(context, params.participantId);
    const lockedParticipant = await this.registrations.lockParticipantOrThrow(participant.id);

    if (lockedParticipant.status !== 'registered') {
      throw new NotFoundException();
    }

    let record = await this.healthRecords.getByParticipant(participant.id);
    this.ensureMutable(context.turnusStarted, record);
    const version = await this.resolveVersion(record, context.latestVersion);
    this.ensureAttachmentsEnabled(version.definition);

    const cipher = await this.encryption.cipher();
    const now = this.clock.now();

    if (record === null) {
      record = await this.healthRecords.create({
        participantId: participant.id,
        formVersionId: version.id,
        status: 'in_progress',
        source: 'digital',
        encryptedPayload: cipher.encrypt(JSON.stringify(EMPTY_PAYLOAD)),
        completedAt: null,
        updatedAt: now,
      });

      await this.audit.record(guardian, {
        action: 'health_record.create',
        target: { type: 'participant', id: participant.id },
        change: { before: null, after: auditRowOf(record) },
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
      uploadedByActor: `guardian:${guardian.identity}`,
    });

    await this.audit.record(guardian, {
      action: 'health_record.attachment_add',
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: { version: record.version } },
      encryptedFields: ['attachment'],
    });

    const info = (await this.files.describe([fileId])).get(fileId);

    if (info === undefined || !isHealthAttachmentContentType(info.contentType)) {
      throw new Error('The uploaded attachment file could not be read back');
    }

    return {
      attachment: {
        id: attachment.id,
        fileName: info.name,
        contentType: info.contentType,
        size: info.size,
        label,
        uploadedAt: attachment.uploadedAt.toISOString(),
      },
      version: record.version,
      status: record.status,
    };
  }

  /**
   * Create a short-lived download link for a Participant's medical attachment; stays available after lock.
   * @param email signed-in guardian's email
   * @param params Registration, Participant and attachment ids
   * @throws {NotFoundException} when the attachment does not exist on the Participant's Health record
   */
  public async downloadAttachment(email: string, params: GuardianHealthAttachmentParams): Promise<FileLink> {
    const context = await this.loadContext(email, params.registrationId);
    const participant = this.findParticipantOrThrow(context, params.participantId);
    const record = await this.healthRecords.getByParticipant(participant.id);

    if (record === null) {
      throw new NotFoundException();
    }

    const attachment = await this.healthRecords.getAttachmentById(record.id, params.attachmentId);

    if (attachment === null) {
      throw new NotFoundException();
    }

    return this.files.link(attachment.fileId);
  }

  /**
   * Remove a medical attachment row and its encrypted stored file object before lock. Audited.
   * @param actor signed-in guardian
   * @param params Registration, Participant and attachment ids
   * @throws {ForbiddenException} health_record_locked when locked by Turnus start or paper source
   * @throws {NotFoundException} when the attachment does not exist on the Participant's Health record
   */
  public async removeAttachment(actor: Actor, params: GuardianHealthAttachmentParams): Promise<void> {
    const guardian = requireGuardianActor(actor);

    await this.ensureGuardianRegistration(guardian.identity, params.registrationId);
    await this.registrations.lockById(params.registrationId);
    const context = await this.loadContext(guardian.identity, params.registrationId);
    const participant = this.findParticipantOrThrow(context, params.participantId);
    const lockedParticipant = await this.registrations.lockParticipantOrThrow(participant.id);

    if (lockedParticipant.status !== 'registered') {
      throw new NotFoundException();
    }

    const record = await this.healthRecords.getByParticipant(participant.id);

    this.ensureMutable(context.turnusStarted, record);

    if (record === null) {
      throw new NotFoundException();
    }

    const removed = await this.healthRecords.removeAttachment(record.id, params.attachmentId);

    if (removed === null) {
      throw new NotFoundException();
    }

    await this.files.remove(removed.fileId);
    await this.audit.record(guardian, {
      action: 'health_record.attachment_remove',
      target: { type: 'participant', id: participant.id },
      change: { before: { version: record.version }, after: null },
      encryptedFields: ['attachment'],
    });
  }

  /**
   * Verify that the signed-in email is a legal guardian on the Registration (never an access email).
   * @param email signed-in email
   * @param registrationId Registration id
   * @throws {ForbiddenException} health_record_guardian_only when the email is only an access email
   * @throws {NotFoundException} when the Registration is inaccessible or erased
   */
  private async ensureGuardianRegistration(email: string, registrationId: string): Promise<RegistrationEntity> {
    const registration = await this.registrations.getByGuardian(email, registrationId, false);

    if (registration === null) {
      const viaAccess = await this.registrations.getByGuardian(email, registrationId, true);

      if (viaAccess !== null) {
        throw forbidden('health_record_guardian_only', 'Only legal guardians may access Health records');
      }

      throw new NotFoundException();
    }

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    return registration;
  }

  /**
   * Load the Registration, Turnus, Camp and latest published Health record version strictly for a guardian in
   * `registration_guardians`. Access emails receive 403 health_record_guardian_only; strangers receive 404.
   * @param email signed-in email
   * @param registrationId Registration id
   * @throws {NotFoundException} when Health records are inactive for this Camp
   */
  private async loadContext(email: string, registrationId: string): Promise<HealthRecordContext> {
    const registration = await this.ensureGuardianRegistration(email, registrationId);

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (!camp.modules.includes('healthRecord')) {
      throw new NotFoundException();
    }

    const latestVersion = await this.healthForms.getLatestVersion(camp.id);

    if (latestVersion === null) {
      throw new NotFoundException();
    }

    const draft = await this.healthForms.getDraft(camp.id);
    const leadDays = draft === null ? DEFAULT_COMPLETE_BY_DAYS_BEFORE_START : draft.completeByDaysBeforeStart;
    const participants = (await this.registrations.listParticipants(registration.id)).filter(
      ({ status }) => status === 'registered',
    );

    return {
      registration,
      turnus,
      camp,
      latestVersion,
      completeByDate: healthRecordCompleteByDate(turnus.startDate, leadDays),
      turnusStarted: isHealthRecordTurnusLocked(turnus.startDate, this.clock.now()),
      participants,
    };
  }

  /**
   * Find one Registered Participant of the Registration, or throw 404.
   * @param context loaded Registration context
   * @param participantId Participant id
   * @throws {NotFoundException} when the Participant is not a Registered child of this Registration
   */
  private findParticipantOrThrow(context: HealthRecordContext, participantId: string): ParticipantEntity {
    const participant = context.participants.find(({ id }) => id === participantId);

    if (participant === undefined) {
      throw new NotFoundException();
    }

    return participant;
  }

  /**
   * Resolve which Health record form version applies: filled records stay bound to the version they were
   * completed under, while not_done and in_progress records always load the Camp's latest published version.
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
   * Refuse Guardian mutations once the Turnus has started or when the record was handed in on paper.
   * @param turnusStarted whether Turnus.startDate 00:00 Prague has been reached
   * @param record existing Health record, if any
   * @throws {ForbiddenException} health_record_locked
   */
  private ensureMutable(turnusStarted: boolean, record: HealthRecordEntity | null): void {
    const reason = lockReasonOf(turnusStarted, record);

    if (reason !== null) {
      throw forbidden('health_record_locked', `The Health record is locked (${reason})`);
    }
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
   * Refuse attachment upload when the form definition disables attachments.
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
   * Build a 400 validation exception carrying per-field error codes for the portal UI.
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
   * Shape one Participant's Health record for the Guardian portal response.
   * @param participant the Participant
   * @param row stored Health record row, if any
   * @param version active form version
   * @param attachments stored attachment rows
   * @param turnusStarted whether the Turnus has started
   * @param cipher Organisation cipher (needed only when a row exists)
   * @param fileInfo decrypted file metadata by file id
   */
  private presentParticipant(
    participant: ParticipantEntity,
    row: HealthRecordEntity | null,
    version: HealthFormVersionEntity,
    attachments: readonly HealthRecordAttachmentEntity[],
    turnusStarted: boolean,
    cipher: OrganisationCipher | null,
    fileInfo: ReadonlyMap<string, { readonly name: string; readonly contentType: string; readonly size: number }>,
  ): GuardianParticipantHealthRecord {
    const rawPayload = row !== null && cipher !== null ? openPayload(cipher, row) : EMPTY_PAYLOAD;
    const payload =
      row !== null && row.formVersionId !== version.id
        ? projectToDefinition(rawPayload, version.definition)
        : rawPayload;
    const lockReason = lockReasonOf(turnusStarted, row);
    const shownAttachments: HealthRecordAttachment[] = attachments.flatMap((attachment) => {
      const info = fileInfo.get(attachment.fileId);

      if (info === undefined || !isHealthAttachmentContentType(info.contentType)) {
        return [];
      }

      return [
        {
          id: attachment.id,
          fileName: info.name,
          contentType: info.contentType,
          size: info.size,
          label:
            attachment.encryptedLabel === null || cipher === null ? null : cipher.decrypt(attachment.encryptedLabel),
          uploadedAt: attachment.uploadedAt.toISOString(),
        },
      ];
    });

    return {
      participantId: participant.id,
      firstName: participant.firstName,
      lastName: participant.lastName,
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
      locked: lockReason !== null,
      lockReason,
    };
  }
}
