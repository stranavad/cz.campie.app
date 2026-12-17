import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  campLetterWindowOf,
  campLetterWindowStateOf,
  isTargetDeliveryDateAllowed,
  type CreatedCampLetterShareLink,
  type PortalCampLetterBody,
  type PortalCampLetters,
  type RevokeCampLetterShareLinkResponse,
  type WriterCampLetter,
} from '@repo/schema/camp-letters';
import type { FileLink } from '@repo/schema/files';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import type { FileUpload } from '../../../../core/files/file-upload.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { RateLimiter, type RequestLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import { generateSessionToken } from '../../../../core/sessions/session-token.ts';
import { CampLetterShareLinkRepository } from '../../../../repositories/camp-letters/camp-letter-share-link/camp-letter-share-link.repository.ts';
import type { CampLetterEntity } from '../../../../repositories/camp-letters/camp-letter/camp-letter.entity.ts';
import { CampLetterRepository } from '../../../../repositories/camp-letters/camp-letter/camp-letter.repository.ts';
import type { CampEntity } from '../../../../repositories/camps/camp/camp.entity.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { publicLogoUrl } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import type { ParticipantEntity } from '../../../../repositories/registrations/participant/participant.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { effectiveBranding } from '../../../camps/camp-branding/services/camp-branding.service.ts';
import { WebhookDispatchService } from '../../../organisations/webhooks/services/webhook-dispatch.service.ts';
import {
  CAMP_LETTER_PHOTO_LIMITS,
  campLettersBadRequest,
  campLettersConflict,
  campLettersForbidden,
  hashCampLetterToken,
  sealCampLetterPayload,
  takenDatesOf,
  toWriterCampLetterDto,
} from '../../camp-letter-crypto.ts';

interface LoadedParticipantContext {
  readonly participant: ParticipantEntity;
  readonly turnus: TurnusEntity;
  readonly camp: CampEntity;
  readonly isLegalGuardian: boolean;
}

@Injectable()
export class PortalCampLetterService {
  private readonly dailyLimit: number;
  private readonly actionLimit: RequestLimit;

  constructor(
    private readonly letters: CampLetterRepository,
    private readonly shareLinks: CampLetterShareLinkRepository,
    private readonly registrations: RegistrationRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly encryption: EncryptionService,
    private readonly files: FileService,
    private readonly webhooks: WebhookDispatchService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    private readonly rateLimiter: RateLimiter,
    config: ConfigService<Env, true>,
  ) {
    this.dailyLimit = config.get('CAMP_LETTERS_DAILY_LIMIT_PER_PARTICIPANT', { infer: true });
    this.actionLimit = config.get('requestLimits', { infer: true }).guardianAction;
  }

  /**
   * Read the Camp letters state for one Registration in the Guardian portal: anonymous takenDates,
   * strictly the signed-in portal session's own letters, and (for legal Guardians only) active share
   * links and pending share-link letters.
   * @param email the signed-in portal session email
   * @param registrationId Registration id
   * @throws {NotFoundException} when no Registration of the Organisation names this email
   */
  public async getForRegistration(email: string, registrationId: string): Promise<PortalCampLetters> {
    const registration = await this.registrations.getByGuardian(email, registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = effectiveBranding(camp, organisation);
    const participants = await this.registrations.listParticipants(registration.id);
    const guardians = await this.registrations.listGuardians(registration.id);
    const isLegalGuardian = guardians.some((guardian) => guardian.email === email);
    const now = this.clock.now();
    const { opensOn, closesOn } = campLetterWindowOf(turnus);
    const windowState = campLetterWindowStateOf(turnus, now);
    const campLettersEnabled = camp.modules.includes('campLetters');

    const participantIds = participants.map(({ id }) => id);
    const allLetters = campLettersEnabled ? await this.letters.listByParticipants(participantIds) : [];
    const activeShareLinks =
      campLettersEnabled && isLegalGuardian ? await this.shareLinks.listActiveByParticipants(participantIds) : [];

    // Strictly scope own letters by verified login session email and portal writer kind (never share_link).
    const ownLetters = allLetters.filter(
      (letter) =>
        (letter.writerKind === 'guardian' || letter.writerKind === 'access_email') && letter.writerEmail === email,
    );
    const photoLinks = await this.files.links(
      ownLetters.flatMap(({ photoFileId }) => (photoFileId === null ? [] : [photoFileId])),
    );
    const cipher = ownLetters.length > 0 ? await this.encryption.cipher() : null;

    return {
      registrationId: registration.id,
      camp: {
        id: camp.id,
        name: camp.name,
        accentColour: branding.accentColour,
        logoUrl: branding.logoFileId === null ? null : publicLogoUrl(branding.logoFileId),
        campLettersEnabled,
        shareLinksEnabled: campLettersEnabled && camp.campLettersShareLinksEnabled,
      },
      turnus: {
        id: turnus.id,
        name: turnus.name,
        startDate: turnus.startDate,
        endDate: turnus.endDate,
        place: turnus.place,
      },
      windowState,
      opensOn,
      closesOn,
      dailyLimit: this.dailyLimit,
      isLegalGuardian,
      participants: participants.map((participant) => {
        const participantLetters = allLetters.filter((letter) => letter.participantId === participant.id);
        const own = ownLetters.filter((letter) => letter.participantId === participant.id);
        const shareLinkPending = isLegalGuardian
          ? participantLetters.filter(
              (letter) =>
                letter.writerKind === 'share_link' && letter.status === 'pending' && letter.shareLinkId !== null,
            )
          : [];
        const links = activeShareLinks.filter((link) => link.participantId === participant.id);

        return {
          id: participant.id,
          firstName: participant.firstName,
          lastName: participant.lastName,
          status: participant.status,
          takenDates: takenDatesOf(participantLetters, this.dailyLimit),
          ownLetters: cipher === null ? [] : own.map((letter) => toWriterCampLetterDto(letter, cipher, photoLinks)),
          shareLinkPendingLetters: shareLinkPending.map((letter) => ({
            id: letter.id,
            participantId: letter.participantId,
            shareLinkId: letter.shareLinkId as string,
            targetDeliveryDate: letter.targetDeliveryDate,
            status: 'pending' as const,
            createdAt: letter.createdAt.toISOString(),
          })),
          shareLinks: links.map((link) => ({
            id: link.id,
            participantId: link.participantId,
            createdByEmail: link.createdByEmail,
            createdAt: link.createdAt.toISOString(),
            pendingLettersCount: shareLinkPending.filter((letter) => letter.shareLinkId === link.id).length,
          })),
        };
      }),
    };
  }

  /**
   * Create a new pending Camp letter for one Participant from the Guardian portal, enforcing the
   * Turnus writing window, target delivery date bounds and transactional daily limit.
   * @param actor the signed-in portal guardian actor
   * @param participantId Participant id
   * @param body letter fields
   */
  public async create(actor: Actor, participantId: string, body: PortalCampLetterBody): Promise<WriterCampLetter> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    const context = await this.loadParticipantContext(email, participantId, true);
    const now = this.clock.now();

    this.assertWritingOpen(context, now);
    this.assertTargetDeliveryDate(body.targetDeliveryDate, context.turnus, now);
    await this.assertDailySlotAvailable(participantId, body.targetDeliveryDate);

    const cipher = await this.encryption.cipher();
    const writerKind = context.isLegalGuardian ? 'guardian' : 'access_email';
    const created = await this.letters.create({
      turnusId: context.turnus.id,
      participantId,
      targetDeliveryDate: body.targetDeliveryDate,
      status: 'pending',
      writerKind,
      writerEmail: email,
      shareLinkId: null,
      shareWriterTokenHash: null,
      encryptedPayload: sealCampLetterPayload(cipher, {
        recipientTitle: body.recipientTitle,
        body: body.body,
        senderName: body.senderName,
      }),
      photoFileId: null,
      printedAt: null,
      printedByAdminId: null,
      declinedAt: null,
      declinedByAdminId: null,
      encryptedDeclineReason: null,
      createdAt: now,
      updatedAt: now,
    });

    await this.audit.record(actor, {
      action: 'camp_letter.create',
      target: { type: 'participant', id: participantId },
      change: {
        before: null,
        after: { targetDeliveryDate: created.targetDeliveryDate, writerKind: created.writerKind },
      },
      encryptedFields: ['payload'],
    });

    await this.webhooks.dispatch({
      eventType: 'camp_letter.submitted',
      campId: context.camp.id,
      registrationId: context.participant.registrationId,
      targetType: 'camp_letter',
      targetId: created.id,
      actor: { kind: 'guardian' },
      metadata: { participantId },
    });

    return toWriterCampLetterDto(created, cipher, new Map<string, FileLink>());
  }

  /**
   * Update the signed-in portal writer's own pending Camp letter.
   * @param actor the signed-in portal guardian actor
   * @param letterId Camp letter id
   * @param body updated letter fields
   */
  public async update(actor: Actor, letterId: string, body: PortalCampLetterBody): Promise<WriterCampLetter> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    const { letter, context } = await this.loadOwnLetterForWrite(email, letterId);
    const now = this.clock.now();

    this.assertWritingOpen(context, now);
    this.assertTargetDeliveryDate(body.targetDeliveryDate, context.turnus, now);

    if (body.targetDeliveryDate !== letter.targetDeliveryDate) {
      await this.assertDailySlotAvailable(letter.participantId, body.targetDeliveryDate);
    }

    const cipher = await this.encryption.cipher();
    const updated = await this.letters.update(letter.id, {
      targetDeliveryDate: body.targetDeliveryDate,
      encryptedPayload: sealCampLetterPayload(cipher, {
        recipientTitle: body.recipientTitle,
        body: body.body,
        senderName: body.senderName,
      }),
      updatedAt: now,
    });

    await this.audit.record(actor, {
      action: 'camp_letter.update',
      target: { type: 'participant', id: letter.participantId },
      change: {
        before: { targetDeliveryDate: letter.targetDeliveryDate },
        after: { targetDeliveryDate: updated.targetDeliveryDate },
      },
      encryptedFields: ['payload'],
    });

    const photoLinks =
      updated.photoFileId === null ? new Map<string, FileLink>() : await this.files.links([updated.photoFileId]);

    return toWriterCampLetterDto(updated, cipher, photoLinks);
  }

  /**
   * Delete the signed-in portal writer's own pending Camp letter and its stored photo, freeing the daily slot.
   * @param actor the signed-in portal guardian actor
   * @param letterId Camp letter id
   */
  public async remove(actor: Actor, letterId: string): Promise<void> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    const { letter, context } = await this.loadOwnLetterForWrite(email, letterId);
    const now = this.clock.now();

    this.assertWritingOpen(context, now);

    await this.letters.remove(letter.id);

    if (letter.photoFileId !== null) {
      await this.files.remove(letter.photoFileId);
    }

    await this.audit.record(actor, {
      action: 'camp_letter.delete',
      target: { type: 'participant', id: letter.participantId },
      change: {
        before: { targetDeliveryDate: letter.targetDeliveryDate, hasPhoto: letter.photoFileId !== null },
        after: null,
      },
    });
  }

  /**
   * Upload or replace the encrypted back-side photo of the signed-in portal writer's own pending letter.
   * @param actor the signed-in portal guardian actor
   * @param letterId Camp letter id
   * @param upload uploaded image
   */
  public async uploadPhoto(actor: Actor, letterId: string, upload: FileUpload): Promise<WriterCampLetter> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    const { letter, context } = await this.loadOwnLetterForWrite(email, letterId);
    const now = this.clock.now();

    this.assertWritingOpen(context, now);

    const fileId = await this.files.store(upload, CAMP_LETTER_PHOTO_LIMITS);
    const updated = await this.letters.update(letter.id, { photoFileId: fileId, updatedAt: now });

    if (letter.photoFileId !== null) {
      await this.files.remove(letter.photoFileId);
    }

    await this.audit.record(actor, {
      action: 'camp_letter.photo_upload',
      target: { type: 'participant', id: letter.participantId },
      change: {
        before: { hasPhoto: letter.photoFileId !== null },
        after: { hasPhoto: true },
      },
    });

    const cipher = await this.encryption.cipher();
    const photoLinks = await this.files.links([fileId]);

    return toWriterCampLetterDto(updated, cipher, photoLinks);
  }

  /**
   * Remove the back-side photo of the signed-in portal writer's own pending letter.
   * @param actor the signed-in portal guardian actor
   * @param letterId Camp letter id
   */
  public async removePhoto(actor: Actor, letterId: string): Promise<WriterCampLetter> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    const { letter, context } = await this.loadOwnLetterForWrite(email, letterId);
    const now = this.clock.now();

    this.assertWritingOpen(context, now);

    const updated =
      letter.photoFileId === null
        ? letter
        : await this.letters.update(letter.id, { photoFileId: null, updatedAt: now });

    if (letter.photoFileId !== null) {
      await this.files.remove(letter.photoFileId);

      await this.audit.record(actor, {
        action: 'camp_letter.photo_remove',
        target: { type: 'participant', id: letter.participantId },
        change: { before: { hasPhoto: true }, after: { hasPhoto: false } },
      });
    }

    const cipher = await this.encryption.cipher();

    return toWriterCampLetterDto(updated, cipher, new Map<string, FileLink>());
  }

  /**
   * Create a revocable child-scoped relative share link (legal Guardians only).
   * @param actor the signed-in portal guardian actor
   * @param participantId Participant id
   */
  public async createShareLink(actor: Actor, participantId: string): Promise<CreatedCampLetterShareLink> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    const context = await this.loadParticipantContext(email, participantId, false);
    const now = this.clock.now();

    if (!context.isLegalGuardian) {
      throw campLettersForbidden('camp_letter_guardian_only', 'Only legal Guardians may manage share links');
    }

    if (!context.camp.modules.includes('campLetters')) {
      throw campLettersForbidden('camp_letters_disabled', 'Camp letters are disabled for this Camp');
    }

    if (!context.camp.campLettersShareLinksEnabled) {
      throw campLettersForbidden('camp_letter_share_links_disabled', 'Relative share links are disabled for this Camp');
    }

    if (context.participant.status !== 'registered' || campLetterWindowStateOf(context.turnus, now) === 'closed') {
      throw campLettersForbidden('camp_letters_closed', 'Camp letters are closed for this Participant');
    }

    const token = generateSessionToken();
    const created = await this.shareLinks.create({
      participantId,
      tokenHash: hashCampLetterToken(token),
      createdByEmail: email,
      createdAt: now,
    });

    await this.audit.record(actor, {
      action: 'camp_letter_share_link.create',
      target: { type: 'participant', id: participantId },
      change: { before: null, after: {} },
    });

    return {
      id: created.id,
      participantId: created.participantId,
      token,
      createdAt: created.createdAt.toISOString(),
    };
  }

  /**
   * Revoke a child-scoped share link and immediately delete all pending letters created via it,
   * removing their stored photos and freeing those daily slots (legal Guardians only).
   * @param actor the signed-in portal guardian actor
   * @param participantId Participant id
   * @param shareLinkId share link id
   * @throws {NotFoundException} when the share link does not belong to this Participant
   */
  public async revokeShareLink(
    actor: Actor,
    participantId: string,
    shareLinkId: string,
  ): Promise<RevokeCampLetterShareLinkResponse> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    // Lock the Participant row first to serialize against concurrent share-link writes on this child.
    const context = await this.loadParticipantContext(email, participantId, true);

    if (!context.isLegalGuardian) {
      throw campLettersForbidden('camp_letter_guardian_only', 'Only legal Guardians may manage share links');
    }

    const link = await this.shareLinks.getByIdForUpdate(shareLinkId);

    if (link === null || link.participantId !== participantId) {
      throw new NotFoundException();
    }

    if (link.revokedAt === null) {
      await this.shareLinks.revoke(link.id, this.clock.now());
    }

    const removed = await this.letters.removePendingByShareLink(link.id);

    for (const { photoFileId } of removed) {
      if (photoFileId !== null) {
        await this.files.remove(photoFileId);
      }
    }

    await this.audit.record(actor, {
      action: 'camp_letter_share_link.revoke',
      target: { type: 'participant', id: participantId },
      change: {
        before: null,
        after: { deletedPendingLetters: removed.length },
      },
    });

    return { deletedPendingLetters: removed.length };
  }

  /**
   * Cancel a single pending share-link letter scheduled for this child so a leaked link can never lock
   * the family out (legal Guardians only).
   * @param actor the signed-in portal guardian actor
   * @param participantId Participant id
   * @param letterId Camp letter id
   * @throws {NotFoundException} when no matching share-link letter exists for this Participant
   */
  public async cancelShareLinkLetter(actor: Actor, participantId: string, letterId: string): Promise<void> {
    const email = this.requireGuardianActor(actor);
    await this.admitGuardianAction(actor, email);

    // Lock the Participant row first to keep the lock hierarchy consistent (participants -> camp_letters).
    const context = await this.loadParticipantContext(email, participantId, true);

    if (!context.isLegalGuardian) {
      throw campLettersForbidden('camp_letter_guardian_only', 'Only legal Guardians may cancel share-link letters');
    }

    const letter = await this.letters.getByIdForUpdate(letterId);

    if (letter === null || letter.participantId !== participantId || letter.writerKind !== 'share_link') {
      throw new NotFoundException();
    }

    if (letter.status !== 'pending') {
      throw campLettersConflict('camp_letter_locked', 'Only pending letters may be cancelled');
    }

    await this.letters.remove(letter.id);

    if (letter.photoFileId !== null) {
      await this.files.remove(letter.photoFileId);
    }

    await this.audit.record(actor, {
      action: 'camp_letter.cancel_share_link',
      target: { type: 'participant', id: participantId },
      change: {
        before: { targetDeliveryDate: letter.targetDeliveryDate, hasPhoto: letter.photoFileId !== null },
        after: null,
      },
    });
  }

  private requireGuardianActor(actor: Actor): string {
    if (actor.kind !== 'guardian') {
      throw new Error('Expected a guardian actor');
    }

    return actor.identity;
  }

  private async admitGuardianAction(actor: Actor, email: string): Promise<void> {
    if (actor.kind === 'system') {
      return;
    }

    await this.rateLimiter.admit(this.actionLimit, { ipAddress: actor.ipAddress, target: email });
  }

  private async loadParticipantContext(
    email: string,
    participantId: string,
    lockParticipant: boolean,
  ): Promise<LoadedParticipantContext> {
    const participant = lockParticipant
      ? await this.registrations.lockParticipantOrThrow(participantId)
      : await this.registrations.getParticipant(participantId);

    if (participant === null) {
      throw new NotFoundException();
    }

    const registration = await this.registrations.getByGuardian(email, participant.registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const guardians = await this.registrations.listGuardians(registration.id);
    const isLegalGuardian = guardians.some((guardian) => guardian.email === email);

    return { participant, turnus, camp, isLegalGuardian };
  }

  private async loadOwnLetterForWrite(
    email: string,
    letterId: string,
  ): Promise<{ readonly letter: CampLetterEntity; readonly context: LoadedParticipantContext }> {
    const existing = await this.letters.getById(letterId);

    // Strictly isolate by verified login session email and portal writer kind (never share_link).
    if (
      existing === null ||
      (existing.writerKind !== 'guardian' && existing.writerKind !== 'access_email') ||
      existing.writerEmail !== email
    ) {
      throw new NotFoundException();
    }

    // Lock the Participant row before locking the letter row to keep one global lock order across writes.
    const context = await this.loadParticipantContext(email, existing.participantId, true);
    const letter = await this.letters.getByIdForUpdate(letterId);

    if (
      letter === null ||
      (letter.writerKind !== 'guardian' && letter.writerKind !== 'access_email') ||
      letter.writerEmail !== email
    ) {
      throw new NotFoundException();
    }

    if (letter.status !== 'pending') {
      throw campLettersConflict('camp_letter_locked', 'Printed or declined letters can no longer be modified');
    }

    return { letter, context };
  }

  private assertWritingOpen(context: LoadedParticipantContext, now: Date): void {
    if (!context.camp.modules.includes('campLetters')) {
      throw campLettersForbidden('camp_letters_disabled', 'Camp letters are disabled for this Camp');
    }

    if (context.participant.status !== 'registered' || campLetterWindowStateOf(context.turnus, now) !== 'open') {
      throw campLettersForbidden('camp_letters_closed', 'Camp letter writing is closed for this Participant');
    }
  }

  private assertTargetDeliveryDate(targetDeliveryDate: string, turnus: TurnusEntity, now: Date): void {
    if (!isTargetDeliveryDateAllowed(targetDeliveryDate, turnus, now)) {
      throw campLettersBadRequest(
        'camp_letter_date_invalid',
        'Target delivery date must lie inside the Turnus dates and not be in the past',
      );
    }
  }

  private async assertDailySlotAvailable(participantId: string, targetDeliveryDate: string): Promise<void> {
    const existing = await this.letters.countForParticipantOnDate(participantId, targetDeliveryDate);

    if (existing >= this.dailyLimit) {
      throw campLettersConflict(
        'camp_letter_daily_limit',
        'The daily Camp letter limit for this Participant and date has been reached',
      );
    }
  }
}
