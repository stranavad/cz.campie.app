import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  campLetterWindowStateOf,
  isTargetDeliveryDateAllowed,
  type ShareLinkCampLetterBody,
  type ShareLinkCampLetters,
  type UpdateShareLinkCampLetterBody,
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
import type { CampLetterShareLinkEntity } from '../../../../repositories/camp-letters/camp-letter-share-link/camp-letter-share-link.entity.ts';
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
  campLettersGone,
  hashCampLetterToken,
  sealCampLetterPayload,
  takenDatesOf,
  toWriterCampLetterDto,
} from '../../camp-letter-crypto.ts';

export interface IssuedShareWriterCookie {
  readonly token: string;
  readonly now: Date;
}

interface ResolvedShareLinkContext {
  readonly link: CampLetterShareLinkEntity;
  readonly participant: ParticipantEntity;
  readonly turnus: TurnusEntity;
  readonly camp: CampEntity;
}

@Injectable()
export class ShareLinkCampLetterService {
  private readonly dailyLimit: number;
  private readonly shareLinkLimit: RequestLimit;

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
    this.shareLinkLimit = config.get('requestLimits', { infer: true }).campLetterShareLink;
  }

  /**
   * Read the public share-link Camp letter composer data: ONLY Camp branding, child's first name,
   * Turnus dates, anonymous takenDates, and letters written by this browser's per-writer cookie.
   * Issues a new per-writer cookie token if the browser does not already hold one.
   * @param token raw share-link bearer token from the URL
   * @param existingWriterToken existing per-writer cookie token, or null
   */
  public async get(
    token: string,
    existingWriterToken: string | null,
  ): Promise<{ readonly data: ShareLinkCampLetters; readonly issuedCookie: IssuedShareWriterCookie | null }> {
    const context = await this.resolveActiveLink(token, false);
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const branding = effectiveBranding(context.camp, organisation);
    const now = this.clock.now();

    const issuedCookie: IssuedShareWriterCookie | null =
      existingWriterToken === null ? { token: generateSessionToken(), now } : null;
    const writerTokenHash = hashCampLetterToken(existingWriterToken ?? (issuedCookie as IssuedShareWriterCookie).token);

    const allLetters = await this.letters.listByParticipants([context.participant.id]);
    // Strictly isolate share-link reads by share_link_id + per-writer cookie hash (never typed email).
    const ownLetters = allLetters.filter(
      (letter) =>
        letter.writerKind === 'share_link' &&
        letter.shareLinkId === context.link.id &&
        letter.shareWriterTokenHash === writerTokenHash,
    );
    const photoLinks = await this.files.links(
      ownLetters.flatMap(({ photoFileId }) => (photoFileId === null ? [] : [photoFileId])),
    );
    const cipher = ownLetters.length > 0 ? await this.encryption.cipher() : null;

    return {
      data: {
        camp: {
          name: context.camp.name,
          accentColour: branding.accentColour,
          logoUrl: branding.logoFileId === null ? null : publicLogoUrl(branding.logoFileId),
        },
        turnus: {
          name: context.turnus.name,
          startDate: context.turnus.startDate,
          endDate: context.turnus.endDate,
        },
        participant: {
          firstName: context.participant.firstName,
        },
        dailyLimit: this.dailyLimit,
        takenDates: takenDatesOf(allLetters, this.dailyLimit),
        ownLetters:
          cipher === null ? [] : ownLetters.map((letter) => toWriterCampLetterDto(letter, cipher, photoLinks)),
      },
      issuedCookie,
    };
  }

  /**
   * Create a pending Camp letter via an active relative share link, scoped to the browser's per-writer
   * httpOnly cookie token and rate-limited by IP and share link.
   * @param token raw share-link bearer token
   * @param existingWriterToken existing per-writer cookie token, or null
   * @param body letter payload including relative's display name and moderation email
   * @param ipAddress caller IP address
   */
  public async create(
    token: string,
    existingWriterToken: string | null,
    body: ShareLinkCampLetterBody,
    ipAddress: string,
  ): Promise<{ readonly letter: WriterCampLetter; readonly issuedCookie: IssuedShareWriterCookie | null }> {
    await this.rateLimiter.admitAddress(this.shareLinkLimit, ipAddress);

    const context = await this.resolveActiveLink(token, true);
    await this.rateLimiter.admitTarget(this.shareLinkLimit, context.link.id);

    const now = this.clock.now();

    this.assertTargetDeliveryDate(body.targetDeliveryDate, context.turnus, now);
    await this.assertDailySlotAvailable(context.participant.id, body.targetDeliveryDate);

    const issuedCookie: IssuedShareWriterCookie | null =
      existingWriterToken === null ? { token: generateSessionToken(), now } : null;
    const writerTokenHash = hashCampLetterToken(existingWriterToken ?? (issuedCookie as IssuedShareWriterCookie).token);

    const cipher = await this.encryption.cipher();
    const created = await this.letters.create({
      turnusId: context.turnus.id,
      participantId: context.participant.id,
      targetDeliveryDate: body.targetDeliveryDate,
      status: 'pending',
      writerKind: 'share_link',
      writerEmail: body.writerEmail,
      shareLinkId: context.link.id,
      shareWriterTokenHash: writerTokenHash,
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

    await this.audit.record(this.shareLinkActor(context.link.id, ipAddress), {
      action: 'camp_letter.create',
      target: { type: 'participant', id: context.participant.id },
      change: {
        before: null,
        after: { targetDeliveryDate: created.targetDeliveryDate, writerKind: 'share_link' },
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
      metadata: { participantId: context.participant.id },
    });

    return {
      letter: toWriterCampLetterDto(created, cipher, new Map<string, FileLink>()),
      issuedCookie,
    };
  }

  /**
   * Update a pending Camp letter created via this share link by this browser's per-writer cookie.
   * @param token raw share-link bearer token
   * @param writerToken per-writer cookie token, or null
   * @param letterId Camp letter id
   * @param body updated letter fields
   * @param ipAddress caller IP address
   */
  public async update(
    token: string,
    writerToken: string | null,
    letterId: string,
    body: UpdateShareLinkCampLetterBody,
    ipAddress: string,
  ): Promise<WriterCampLetter> {
    await this.rateLimiter.admitAddress(this.shareLinkLimit, ipAddress);

    const { context, letter } = await this.loadOwnShareLinkLetter(token, writerToken, letterId);
    await this.rateLimiter.admitTarget(this.shareLinkLimit, context.link.id);

    const now = this.clock.now();

    this.assertTargetDeliveryDate(body.targetDeliveryDate, context.turnus, now);

    if (body.targetDeliveryDate !== letter.targetDeliveryDate) {
      await this.assertDailySlotAvailable(context.participant.id, body.targetDeliveryDate);
    }

    const cipher = await this.encryption.cipher();
    const updated = await this.letters.update(letter.id, {
      targetDeliveryDate: body.targetDeliveryDate,
      ...(body.writerEmail === undefined ? {} : { writerEmail: body.writerEmail }),
      encryptedPayload: sealCampLetterPayload(cipher, {
        recipientTitle: body.recipientTitle,
        body: body.body,
        senderName: body.senderName,
      }),
      updatedAt: now,
    });

    await this.audit.record(this.shareLinkActor(context.link.id, ipAddress), {
      action: 'camp_letter.update',
      target: { type: 'participant', id: context.participant.id },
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
   * Delete a pending Camp letter created via this share link by this browser's per-writer cookie,
   * removing its photo and freeing the daily slot.
   * @param token raw share-link bearer token
   * @param writerToken per-writer cookie token, or null
   * @param letterId Camp letter id
   * @param ipAddress caller IP address
   */
  public async remove(token: string, writerToken: string | null, letterId: string, ipAddress: string): Promise<void> {
    await this.rateLimiter.admitAddress(this.shareLinkLimit, ipAddress);

    const { context, letter } = await this.loadOwnShareLinkLetter(token, writerToken, letterId);
    await this.rateLimiter.admitTarget(this.shareLinkLimit, context.link.id);

    await this.letters.remove(letter.id);

    if (letter.photoFileId !== null) {
      await this.files.remove(letter.photoFileId);
    }

    await this.audit.record(this.shareLinkActor(context.link.id, ipAddress), {
      action: 'camp_letter.delete',
      target: { type: 'participant', id: context.participant.id },
      change: {
        before: { targetDeliveryDate: letter.targetDeliveryDate, hasPhoto: letter.photoFileId !== null },
        after: null,
      },
    });
  }

  /**
   * Upload or replace the encrypted back-side photo of a pending share-link Camp letter owned by this
   * browser's per-writer cookie.
   * @param token raw share-link bearer token
   * @param writerToken per-writer cookie token, or null
   * @param letterId Camp letter id
   * @param upload uploaded image
   * @param ipAddress caller IP address
   */
  public async uploadPhoto(
    token: string,
    writerToken: string | null,
    letterId: string,
    upload: FileUpload,
    ipAddress: string,
  ): Promise<WriterCampLetter> {
    await this.rateLimiter.admitAddress(this.shareLinkLimit, ipAddress);

    const { context, letter } = await this.loadOwnShareLinkLetter(token, writerToken, letterId);
    await this.rateLimiter.admitTarget(this.shareLinkLimit, context.link.id);

    const fileId = await this.files.store(upload, CAMP_LETTER_PHOTO_LIMITS);
    const updated = await this.letters.update(letter.id, { photoFileId: fileId, updatedAt: this.clock.now() });

    if (letter.photoFileId !== null) {
      await this.files.remove(letter.photoFileId);
    }

    await this.audit.record(this.shareLinkActor(context.link.id, ipAddress), {
      action: 'camp_letter.photo_upload',
      target: { type: 'participant', id: context.participant.id },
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
   * Remove the back-side photo of a pending share-link Camp letter owned by this browser's per-writer cookie.
   * @param token raw share-link bearer token
   * @param writerToken per-writer cookie token, or null
   * @param letterId Camp letter id
   * @param ipAddress caller IP address
   */
  public async removePhoto(
    token: string,
    writerToken: string | null,
    letterId: string,
    ipAddress: string,
  ): Promise<WriterCampLetter> {
    await this.rateLimiter.admitAddress(this.shareLinkLimit, ipAddress);

    const { context, letter } = await this.loadOwnShareLinkLetter(token, writerToken, letterId);
    await this.rateLimiter.admitTarget(this.shareLinkLimit, context.link.id);

    const updated =
      letter.photoFileId === null
        ? letter
        : await this.letters.update(letter.id, { photoFileId: null, updatedAt: this.clock.now() });

    if (letter.photoFileId !== null) {
      await this.files.remove(letter.photoFileId);

      await this.audit.record(this.shareLinkActor(context.link.id, ipAddress), {
        action: 'camp_letter.photo_remove',
        target: { type: 'participant', id: context.participant.id },
        change: { before: { hasPhoto: true }, after: { hasPhoto: false } },
      });
    }

    const cipher = await this.encryption.cipher();

    return toWriterCampLetterDto(updated, cipher, new Map<string, FileLink>());
  }

  private shareLinkActor(shareLinkId: string, ipAddress: string): Actor {
    return { kind: 'share_link', identity: shareLinkId, ipAddress };
  }

  private async resolveActiveLink(token: string, lockParticipant: boolean): Promise<ResolvedShareLinkContext> {
    const initialLink = await this.shareLinks.getByTokenHash(hashCampLetterToken(token));

    if (initialLink === null) {
      throw new NotFoundException();
    }

    // For write paths, acquire the Participant lock first and then re-read the share link so concurrent
    // revocation (which also takes the Participant lock) can never race with letter creation or edits.
    const participant = lockParticipant
      ? await this.registrations.lockParticipantOrThrow(initialLink.participantId)
      : await this.registrations.getParticipant(initialLink.participantId);
    const link = lockParticipant ? await this.shareLinks.getById(initialLink.id) : initialLink;

    if (link === null || link.revokedAt !== null) {
      throw campLettersGone('camp_letter_share_link_closed', 'This Camp letter share link has been revoked');
    }

    if (participant === null || participant.status !== 'registered') {
      throw campLettersGone('camp_letter_share_link_closed', 'This Camp letter share link is no longer active');
    }

    const registration = await this.registrations.getById(participant.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      throw campLettersGone('camp_letter_share_link_closed', 'This Camp letter share link is no longer active');
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);

    if (
      !camp.modules.includes('campLetters') ||
      !camp.campLettersShareLinksEnabled ||
      campLetterWindowStateOf(turnus, this.clock.now()) !== 'open'
    ) {
      throw campLettersGone('camp_letter_share_link_closed', 'This Camp letter share link is closed');
    }

    return { link, participant, turnus, camp };
  }

  private async loadOwnShareLinkLetter(
    token: string,
    writerToken: string | null,
    letterId: string,
  ): Promise<{ readonly context: ResolvedShareLinkContext; readonly letter: CampLetterEntity }> {
    const context = await this.resolveActiveLink(token, true);

    if (writerToken === null) {
      throw new NotFoundException();
    }

    const writerTokenHash = hashCampLetterToken(writerToken);
    const letter = await this.letters.getByIdForUpdate(letterId);

    // Strictly scope share-link edits/deletes by share_link_id + per-writer cookie hash (never writer_email).
    if (
      letter === null ||
      letter.writerKind !== 'share_link' ||
      letter.shareLinkId !== context.link.id ||
      letter.shareWriterTokenHash !== writerTokenHash
    ) {
      throw new NotFoundException();
    }

    if (letter.status !== 'pending') {
      throw campLettersConflict('camp_letter_locked', 'Printed or declined letters can no longer be modified');
    }

    return { context, letter };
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
