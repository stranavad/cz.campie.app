import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import type {
  AdminUpload,
  ChildParams,
  ChildRequirementParams,
  InternalDocument,
  RegistrationDocuments,
  ReturnDocumentBody,
  ReviewErrorCode,
} from '@repo/schema/documents';
import type { FileLink } from '@repo/schema/files';
import type { AccessErrorCode } from '@repo/schema/shared';

import { allows, type MemberAccess } from '../../../../core/access/permission.ts';
import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { FileUpload } from '../../../../core/files/file-upload.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import {
  DocumentTypeRepository,
  type DocumentTypeRow,
} from '../../../../repositories/documents/document-type/document-type.repository.ts';
import {
  DocumentUploadRepository,
  type DocumentUploadRow,
} from '../../../../repositories/documents/document-upload/document-upload.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { CampEmailService } from '../../../camps/camp-email/services/camp-email.service.ts';
import { WebhookDispatchService } from '../../../organisations/webhooks/services/webhook-dispatch.service.ts';
import { sendDocumentReturnedJob } from '../document-returned.job.ts';

/**
 * Refuse a review of a document that changed meanwhile.
 */
function stale(): ConflictException {
  const code: ReviewErrorCode = 'document_review_stale';

  return new ConflictException({ code, message: 'The document cannot be reviewed so' });
}

/**
 * Refuse an admin lacking the permission area that governs a Document type: Health for health-flagged ones,
 * Registrations for the rest.
 * @param member the admin's membership
 * @param health whether the Document type holds health data
 * @param level read or write
 * @throws {ForbiddenException} permission_denied when the membership lacks the required area level
 */
function requireDocumentAccess(member: MemberAccess, health: boolean, level: 'read' | 'write'): void {
  const area = health ? 'health' : 'registrations';

  if (!allows(member, { area, level })) {
    const code: AccessErrorCode = 'permission_denied';

    throw new ForbiddenException({ code, message: `This document requires ${area} ${level}` });
  }
}

// Admins reviewing what guardians handed in, handing in on their behalf, and keeping Internal documents
// that no guardian endpoint reads. Non-health requirements are governed by Registrations, health-flagged
// ones by Health (with health_document.* audit actions hidden without Health read).
@Injectable()
export class DocumentReviewService {
  constructor(
    private readonly uploads: DocumentUploadRepository,
    private readonly types: DocumentTypeRepository,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly files: FileService,
    private readonly campEmails: CampEmailService,
    private readonly webhooks: WebhookDispatchService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly clock: Clock,
  ) {}

  /**
   * Show each child's documents on a Registration, scoped to what the admin may read: Registrations read
   * sees every requirement (status only for health-flagged ones without Health read) and Internal documents;
   * Health read alone sees only health-flagged requirements. Health-flagged uploads never carry inline links
   * so every file view goes through the audited download endpoint.
   * @param registrationId Registration id
   * @param member the admin's membership
   */
  public async ofRegistration(registrationId: string, member: MemberAccess): Promise<RegistrationDocuments> {
    const registration = await this.registrations.getByIdOrThrow(registrationId);
    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const participants = await this.registrations.listParticipants(registration.id);
    const canReadRegistrations = allows(member, { area: 'registrations', level: 'read' });
    const canReadHealth = allows(member, { area: 'health', level: 'read' });
    const allRequirements = (await this.types.listByCamp(turnus.campId)).filter(({ kind }) => kind === 'requirement');
    const requirements = canReadRegistrations ? allRequirements : allRequirements.filter(({ health }) => health);
    const healthByTypeId = new Map(requirements.map(({ id, health }) => [id, health]));
    const ids = participants.map(({ id }) => id);
    const uploads = (await this.uploads.listOf(ids)).filter(({ documentTypeId }) => healthByTypeId.has(documentTypeId));
    const internal = canReadRegistrations ? await this.uploads.listInternalOf(ids) : [];
    const links = await this.files.links(
      uploads.flatMap(({ fileId, documentTypeId }) =>
        fileId === null || healthByTypeId.get(documentTypeId) === true ? [] : [fileId],
      ),
    );
    const names = await this.files.names(internal.map(({ fileId }) => fileId));
    const uploadsOf = Map.groupBy(uploads, ({ participantId }) => participantId);
    const internalOf = Map.groupBy(internal, ({ participantId }) => participantId);

    return {
      requirements: requirements.map(
        ({ id, name, dueDate, health, generatedTemplate, submissionMode, openDaysBeforeStart }) => ({
          id,
          name,
          dueDate,
          health,
          generatedTemplate,
          submissionMode,
          openDaysBeforeStart,
        }),
      ),
      participants: participants.map((participant) => ({
        id: participant.id,
        firstName: participant.firstName,
        lastName: participant.lastName,
        uploads: Object.fromEntries(
          [...Map.groupBy(uploadsOf.get(participant.id) ?? [], ({ documentTypeId }) => documentTypeId)].map(
            ([typeId, own]) => {
              const hideNote = healthByTypeId.get(typeId) === true && !canReadHealth;

              return [typeId, own.map((upload) => shownUpload(upload, links, hideNote))];
            },
          ),
        ),
        internal: (internalOf.get(participant.id) ?? []).map((document): InternalDocument => ({
          id: document.id,
          name: names.get(document.fileId) ?? '',
          uploadedAt: document.uploadedAt.toISOString(),
        })),
      })),
    };
  }

  /**
   * Hand out a short-lived link to a handed-in document's file: requires Health read (and audits
   * health_document.view) for health-flagged Document types, otherwise Registrations read.
   * @param actor the admin
   * @param member their membership
   * @param uploadId document upload id
   * @throws {NotFoundException} when the upload does not exist or was handed in on paper
   */
  public async downloadUpload(actor: Actor, member: MemberAccess, uploadId: string): Promise<FileLink> {
    const upload = await this.uploads.getById(uploadId);

    if (upload === null) {
      throw new NotFoundException();
    }

    const documentType = await this.types.getByIdOrThrow(upload.documentTypeId);

    requireDocumentAccess(member, documentType.health, 'read');

    if (upload.fileId === null) {
      throw new NotFoundException();
    }

    if (documentType.health) {
      await this.audit.record(actor, {
        action: 'health_document.view',
        target: { type: 'participant', id: upload.participantId },
        change: { before: null, after: { documentType: documentType.name, uploadedAt: upload.uploadedAt } },
      });
    }

    return this.files.link(upload.fileId);
  }

  /**
   * Approve the newest document of a requirement while it waits, audited.
   * @param actor the admin
   * @param member their membership
   * @param uploadId document id
   * @throws {ConflictException} document_review_stale when it is not the newest, or not pending
   */
  public async approve(actor: Actor, member: MemberAccess, uploadId: string): Promise<AdminUpload> {
    const { upload, documentType } = await this.reviewable(uploadId, member);

    if (upload.status !== 'pending') {
      throw stale();
    }

    return this.review(actor, upload, documentType, { status: 'approved', note: null });
  }

  /**
   * Return the newest document of a requirement with a note, audited, and email both guardians.
   * @param actor the admin
   * @param member their membership
   * @param uploadId document id
   * @param body the note
   * @throws {ConflictException} document_review_stale when it is not the newest, or already returned
   */
  public async returnUpload(
    actor: Actor,
    member: MemberAccess,
    uploadId: string,
    body: ReturnDocumentBody,
  ): Promise<AdminUpload> {
    const { upload, documentType } = await this.reviewable(uploadId, member);

    if (upload.status === 'returned') {
      throw stale();
    }

    const returned = await this.review(actor, upload, documentType, { status: 'returned', note: body.note });
    const participant = await this.registrations.getParticipantOrThrow(upload.participantId);

    (await this.registrations.listGuardians(participant.registrationId)).forEach((_, index) =>
      this.jobs.enqueue(sendDocumentReturnedJob, { uploadId, guardian: index + 1 }),
    );

    return returned;
  }

  /**
   * Hand in a file for a child's requirement on the guardians' behalf, Approved at once, audited.
   * @param actor the admin
   * @param member their membership
   * @param params the Registration, child and requirement
   * @param upload the file
   */
  public async uploadOnBehalf(
    actor: Actor,
    member: MemberAccess,
    params: ChildRequirementParams,
    upload: FileUpload,
  ): Promise<AdminUpload> {
    const { participant, requirement } = await this.requirementFor(member, params);
    const fileId = await this.files.store(upload);

    return this.handIn(actor, participant, requirement, fileId);
  }

  /**
   * Mark a child's requirement handed in on paper, Approved without a file, audited.
   * @param actor the admin
   * @param member their membership
   * @param params the Registration, child and requirement
   */
  public async markOnPaper(actor: Actor, member: MemberAccess, params: ChildRequirementParams): Promise<AdminUpload> {
    const { participant, requirement } = await this.requirementFor(member, params);

    return this.handIn(actor, participant, requirement, null);
  }

  /**
   * Attach an Internal document to a child, audited.
   * @param actor the admin
   * @param params the Registration and child
   * @param upload the file
   */
  public async addInternal(actor: Actor, params: ChildParams, upload: FileUpload): Promise<InternalDocument> {
    // The Platform operator under a support grant acts under their own admin identity.
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin attaches an Internal document');
    }

    const fileId = await this.files.store(upload);
    const participant = await this.childOf(params.registrationId, params.participantId);
    const document = await this.uploads.addInternal({
      participantId: participant.id,
      fileId,
      uploadedByAdminId: actor.identity,
      uploadedAt: this.clock.now(),
    });

    await this.audit.record(actor, {
      action: 'internal_document.create',
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: document },
    });

    return { id: document.id, name: upload.name, uploadedAt: document.uploadedAt.toISOString() };
  }

  /**
   * Hand out a short-lived link to an Internal document's file, audited as a view of the document.
   * @param actor the admin
   * @param internalDocumentId Internal document id
   * @throws {NotFoundException} when the Organisation has no such Internal document
   */
  public async openInternal(actor: Actor, internalDocumentId: string): Promise<FileLink> {
    const document = await this.uploads.getInternalById(internalDocumentId);

    if (document === null) {
      throw new NotFoundException();
    }

    // On the child's record, so its history shows who looked; the upload time tells its documents apart.
    await this.audit.record(actor, {
      action: 'internal_document.view',
      target: { type: 'participant', id: document.participantId },
      change: { before: null, after: { uploadedAt: document.uploadedAt } },
    });

    return this.files.link(document.fileId);
  }

  /**
   * Remove an Internal document and its file, audited.
   * @param actor the admin
   * @param internalDocumentId Internal document id
   * @throws {NotFoundException} when the Organisation has no such Internal document
   */
  public async removeInternal(actor: Actor, internalDocumentId: string): Promise<void> {
    const removed = await this.uploads.removeInternal(internalDocumentId);

    if (removed === null) {
      throw new NotFoundException();
    }

    await this.files.remove(removed.fileId);
    await this.audit.record(actor, {
      action: 'internal_document.remove',
      target: { type: 'participant', id: removed.participantId },
      change: { before: removed, after: null },
    });
  }

  /**
   * Tell one guardian a document came back, with the Camp's wording, unless the Camp switched it off.
   * @param uploadId the returned document
   * @param guardian the guardian's position, 1 or 2
   */
  public async sendReturned(uploadId: string, guardian: number): Promise<void> {
    const upload = await this.uploads.lockById(uploadId);

    // A document handed in again or approved meanwhile is no news to send.
    if (upload === null || upload.status !== 'returned') {
      return;
    }

    const participant = await this.registrations.getParticipantOrThrow(upload.participantId);
    const recipient = (await this.registrations.listGuardians(participant.registrationId))[guardian - 1];
    const registration = await this.registrations.getByIdOrThrow(participant.registrationId);
    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);

    if (recipient !== undefined) {
      await this.campEmails.send(turnus.campId, 'document_returned', {
        values: { deti: `${participant.firstName} ${participant.lastName}`, turnus: turnus.name },
        to: [recipient.email],
      });
    }
  }

  /**
   * Find a handed-in document an admin may review: check write permission for its Document type, lock it
   * and its child, and confirm it is the newest for that requirement.
   * @param uploadId document id
   * @param member the admin's membership
   * @throws {NotFoundException} when the Organisation has no such document
   * @throws {ConflictException} document_review_stale when a newer one was handed in
   */
  private async reviewable(
    uploadId: string,
    member: MemberAccess,
  ): Promise<{ upload: DocumentUploadRow; documentType: DocumentTypeRow }> {
    const upload = await this.uploads.lockById(uploadId);

    if (upload === null) {
      throw new NotFoundException();
    }

    const documentType = await this.types.getByIdOrThrow(upload.documentTypeId);

    requireDocumentAccess(member, documentType.health, 'write');

    // The child stays locked as for a guardian's upload, so none lands between this check and the review.
    await this.registrations.lockParticipantOrThrow(upload.participantId);
    const newest = await this.uploads.getNewest(upload.participantId, upload.documentTypeId);

    if (newest?.id !== upload.id || upload.clearedAt !== null) {
      throw stale();
    }

    return { upload, documentType };
  }

  /**
   * Set a document's review, audited under `health_document.*` for health-flagged types.
   * @param actor the admin
   * @param before the document as it is
   * @param documentType its Document type
   * @param review the new status and note
   */
  private async review(
    actor: Actor,
    before: DocumentUploadRow,
    documentType: DocumentTypeRow,
    review: { status: DocumentUploadRow['status']; note: string | null },
  ): Promise<AdminUpload> {
    const after = await this.uploads.review(before.id, review);
    const action = documentType.health
      ? review.status === 'approved'
        ? 'health_document.approve'
        : 'health_document.return'
      : review.status === 'approved'
        ? 'document_upload.approve'
        : 'document_upload.return';

    await this.audit.record(actor, {
      action,
      target: { type: 'participant', id: before.participantId },
      change: { before, after },
    });

    const participant = await this.registrations.getParticipantOrThrow(before.participantId);

    await this.webhooks.dispatch({
      eventType: 'document.reviewed',
      campId: documentType.campId,
      registrationId: participant.registrationId,
      targetType: 'document_upload',
      targetId: after.id,
      actor: { kind: 'admin' },
      metadata: { participantId: before.participantId },
    });

    const links =
      documentType.health || after.fileId === null
        ? new Map<string, FileLink>()
        : await this.files.links([after.fileId]);

    return shownUpload(after, links, false);
  }

  /**
   * Resolve the child and requirement for an admin hand-in, checking write permission before storing any file.
   * @param member the admin's membership
   * @param params the Registration, child and requirement
   * @throws {NotFoundException} when the Registration, child or requirement is missing or not a requirement
   */
  private async requirementFor(
    member: MemberAccess,
    params: ChildRequirementParams,
  ): Promise<{ participant: ParticipantEntity; requirement: DocumentTypeRow }> {
    const participant = await this.childOf(params.registrationId, params.participantId);
    const registration = await this.registrations.getByIdOrThrow(params.registrationId);
    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const requirement = await this.types.holdOrThrow(turnus.campId, params.documentTypeId);

    if (requirement.kind !== 'requirement') {
      throw new NotFoundException();
    }

    requireDocumentAccess(member, requirement.health, 'write');

    return { participant, requirement };
  }

  /**
   * Hand in a requirement for a child as the admin, Approved at once, audited under `health_document.*`
   * for health-flagged types.
   * @param actor the admin
   * @param participant the child
   * @param requirement the requirement Document type
   * @param fileId the stored file, or null for paper
   * @throws {ConflictException} document_review_stale when the requirement is already approved
   */
  private async handIn(
    actor: Actor,
    participant: ParticipantEntity,
    requirement: DocumentTypeRow,
    fileId: string | null,
  ): Promise<AdminUpload> {
    if (actor.kind !== 'admin' && actor.kind !== 'operator') {
      throw new Error('Only an admin hands in on behalf of the guardians');
    }

    await this.registrations.lockParticipantOrThrow(participant.id);

    // A second click from a page not yet refreshed adds nothing to an approved or cleared requirement.
    const newest = await this.uploads.getNewest(participant.id, requirement.id);

    if (newest !== null && (newest.status === 'approved' || newest.clearedAt !== null)) {
      throw stale();
    }

    const created = await this.uploads.create({
      participantId: participant.id,
      documentTypeId: requirement.id,
      fileId,
      status: 'approved',
      uploadedByAdminId: actor.identity,
      uploadedAt: this.clock.now(),
    });
    const action = requirement.health
      ? fileId === null
        ? 'health_document.on_paper'
        : 'health_document.upload'
      : fileId === null
        ? 'document_upload.paper'
        : 'document_upload.create';

    await this.audit.record(actor, {
      action,
      target: { type: 'participant', id: participant.id },
      change: { before: null, after: created },
    });

    if (fileId !== null) {
      await this.webhooks.dispatch({
        eventType: 'document.uploaded',
        campId: requirement.campId,
        registrationId: participant.registrationId,
        targetType: 'document_upload',
        targetId: created.id,
        actor: { kind: 'admin' },
        metadata: { participantId: participant.id },
      });
    }

    const links =
      requirement.health || fileId === null ? new Map<string, FileLink>() : await this.files.links([fileId]);

    return shownUpload(created, links, false);
  }

  /**
   * Find a child of a Registration of the current Organisation.
   * @param registrationId Registration id
   * @param participantId Participant id
   * @throws {NotFoundException} when the Registration has no such child
   */
  private async childOf(registrationId: string, participantId: string): Promise<ParticipantEntity> {
    // Locked so an erasure waits for what is handed in now; an erased Registration takes nothing.
    if ((await this.registrations.lockByIdOrThrow(registrationId)).erasedAt !== null) {
      throw new NotFoundException();
    }

    const participant = (await this.registrations.listParticipants(registrationId)).find(
      ({ id }) => id === participantId,
    );

    if (participant === undefined) {
      throw new NotFoundException();
    }

    return participant;
  }
}

/**
 * Show a handed-in document to an admin.
 * @param upload the document
 * @param links short-lived links by file id (empty for health-flagged Document types)
 * @param hideNote whether to omit the review note (for health-flagged documents without Health read)
 */
function shownUpload(upload: DocumentUploadRow, links: ReadonlyMap<string, FileLink>, hideNote: boolean): AdminUpload {
  return {
    id: upload.id,
    status: upload.clearedAt !== null ? 'cleared' : upload.status,
    note: hideNote ? null : upload.note,
    uploadedAt: upload.uploadedAt.toISOString(),
    uploadedBy: upload.uploadedByEmail,
    byAdmin: upload.uploadedByAdminId !== null,
    hasFile: upload.fileId !== null,
    file: upload.fileId === null ? null : (links.get(upload.fileId) ?? null),
  };
}
