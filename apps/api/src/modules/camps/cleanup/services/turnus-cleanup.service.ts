import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

import {
  isBeforeStatutoryDeadline,
  isCleanupReminderDue,
  isTurnusFinished,
  REGISTRATION_FIELD_CATALOGUE,
  STATUTORY_RETENTION_MONTHS,
  statutoryRetainUntil,
  type CleanupCategory,
  type CleanupCategoryCounts,
  type RunTurnusCleanupBody,
  type TurnusCleanupErrorCode,
  type TurnusCleanupPreview,
} from '@repo/schema/camps';
import { answerValueSchema, sensitiveKeys, type SensitiveKeys } from '@repo/schema/form-engine';
import { addDays, addMonths, czechDate, pragueDateOf } from '@repo/schema/shared';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import type { Encrypted, OrganisationCipher } from '../../../../core/encryption/cipher.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { FileService } from '../../../../core/files/file.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { MembershipRepository } from '../../../../repositories/admins/membership/membership.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { RegistrationFormRepository } from '../../../../repositories/camps/registration-form/registration-form.repository.ts';
import {
  TurnusCleanupRepository,
  type ProtectedCleanupCategory,
  type TurnusCleanupSnapshot,
} from '../../../../repositories/camps/turnus-cleanup/turnus-cleanup.repository.ts';
import type { TurnusEntity } from '../../../../repositories/camps/turnus/turnus.entity.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import type { TurnusCleanupReminderProps } from '../turnus-cleanup-reminder.email.tsx';
import { turnusCleanupReminderJob } from '../turnus-cleanup-reminder.job.ts';

const sealedAnswersSchema = z.record(z.string(), answerValueSchema);

/**
 * Treat any key marked `health` in the form catalogue/definitions - plus any unknown sealed key from a
 * removed custom health field - as health-sensitivity data, leaving `birthNumber` ('encrypted') intact.
 * @param key answer key
 * @param sensitive sensitive key map from all published form versions
 */
function isHealthAnswerKey(key: string, sensitive: SensitiveKeys): boolean {
  const level = sensitive.get(key);

  return level === 'health' || level === undefined;
}

/**
 * Format an admin's display name from their first/last name, falling back to email, or null when the admin
 * account no longer exists.
 * @param firstName optional first name
 * @param lastName optional last name
 * @param email optional admin email
 */
function adminDisplayName(firstName: string | null, lastName: string | null, email: string | null): string | null {
  const joined = [firstName, lastName]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part !== '')
    .join(' ');

  return joined !== '' ? joined : email;
}

/**
 * Decrypt a sealed answers payload to a validated answer record.
 * @param cipher Organisation cipher
 * @param ciphertext encrypted bytea payload
 */
function decryptSealedAnswers(cipher: OrganisationCipher, ciphertext: Encrypted): Record<string, unknown> {
  return sealedAnswersSchema.parse(JSON.parse(cipher.decrypt(ciphertext)));
}

// Owner-only Post-Turnus cleanup respecting Czech 6-month statutory retention (§ 11 odst. 1 písm. e)
// zákona č. 258/2000 Sb.) alongside immediate cleanup of Camp letters and Vedoucí výpis scans, plus the
// 6-month Owner reminder sent through housekeeping.
@Injectable()
export class TurnusCleanupService {
  private readonly appUrl: string;

  constructor(
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly forms: RegistrationFormRepository,
    private readonly cleanup: TurnusCleanupRepository,
    private readonly organisations: OrganisationRepository,
    private readonly memberships: MembershipRepository,
    private readonly admins: AdminRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly encryption: EncryptionService,
    private readonly files: FileService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    this.appUrl = `${config.get('PLATFORM_SCHEME', { infer: true })}://app.${config.get('PLATFORM_DOMAIN', { infer: true })}`;
  }

  /**
   * Preview Post-Turnus cleanup for a Turnus: per-category item counts, 6-month statutory retention date,
   * whether the statutory deadline is still running, and prior cleanup runs.
   * @param turnusId Turnus id
   */
  public async preview(turnusId: string): Promise<TurnusCleanupPreview> {
    const turnus = await this.turnusy.getByIdOrThrow(turnusId);
    const now = this.clock.now();
    const counts = await this.computeCounts(turnus);
    const history = await this.cleanup.listHistory(turnus.id);

    return {
      turnusId: turnus.id,
      turnusName: turnus.name,
      endDate: turnus.endDate,
      finished: isTurnusFinished(turnus.endDate, now),
      statutoryRetainUntil: statutoryRetainUntil(turnus.endDate),
      beforeStatutoryDeadline: isBeforeStatutoryDeadline(turnus.endDate, now),
      counts,
      history: history.map((item) => ({
        id: item.id,
        categories: item.categories,
        clearedByAdminId: item.clearedByAdminId,
        clearedByName: adminDisplayName(item.clearedByFirstName, item.clearedByLastName, item.clearedByEmail),
        clearedAt: item.clearedAt.toISOString(),
      })),
    };
  }

  /**
   * Execute Post-Turnus cleanup for the chosen categories, removing stored objects through FileService,
   * deleting append-only tables through `cleanup_turnus_protected()`, recording the run in `turnus_cleanups`
   * and auditing `turnus.cleanup`. Invoice files, payments, price lines and names are never touched.
   * @param actor the Owner running cleanup
   * @param turnusId Turnus id
   * @param body selected cleanup categories
   * @throws {ForbiddenException} when called by a non-admin actor
   * @throws {NotFoundException} when the Turnus does not belong to the current Organisation
   * @throws {ConflictException} `turnus_not_finished` when the Turnus has not ended yet in Europe/Prague
   */
  public async run(actor: Actor, turnusId: string, body: RunTurnusCleanupBody): Promise<TurnusCleanupPreview> {
    if (actor.kind !== 'admin') {
      throw new ForbiddenException();
    }

    const turnus = await this.turnusy.lockById(turnusId);

    if (turnus === null) {
      throw new NotFoundException();
    }

    const now = this.clock.now();

    if (!isTurnusFinished(turnus.endDate, now)) {
      const code: TurnusCleanupErrorCode = 'turnus_not_finished';

      throw new ConflictException({ code, message: 'Post-Turnus cleanup can only run after the Turnus ends' });
    }

    const selected = new Set<CleanupCategory>(body.categories);
    const snapshot = await this.cleanup.loadSnapshot(turnus.id, { lock: true });
    const fileIdsToRemove: string[] = [];

    if (selected.has('camp_letters')) {
      fileIdsToRemove.push(...(await this.cleanup.clearCampLetters(turnus.id, snapshot.participantIds)));
    }

    if (selected.has('vedouci_vypis_scans')) {
      fileIdsToRemove.push(...(await this.cleanup.clearVedouciVypisScans(turnus.id)));
    }

    if (selected.has('health_records')) {
      fileIdsToRemove.push(...(await this.cleanup.clearHealthRecords(snapshot.participantIds)));
    }

    if (selected.has('guardian_uploads')) {
      fileIdsToRemove.push(...(await this.cleanup.clearGuardianUploads(snapshot.participantIds, now)));
    }

    if (selected.has('internal_documents')) {
      fileIdsToRemove.push(...(await this.cleanup.clearInternalDocuments(snapshot.participantIds)));
    }

    if (selected.has('prihlasky')) {
      fileIdsToRemove.push(...(await this.cleanup.clearPrihlasky(snapshot.participantIds)));
    }

    if (selected.has('registration_health_note') || selected.has('birth_numbers')) {
      await this.stripEncryptedAnswers(
        turnus.campId,
        snapshot,
        selected.has('registration_health_note'),
        selected.has('birth_numbers'),
      );
    }

    const protectedCategories: ProtectedCleanupCategory[] = [];

    if (selected.has('camp_health_log')) {
      protectedCategories.push('camp_health_log');
    }

    if (selected.has('signed_consents')) {
      fileIdsToRemove.push(...(await this.cleanup.listSignedConsentFiles(snapshot.participantIds)));
      protectedCategories.push('signed_consents');
    }

    if (protectedCategories.length > 0) {
      await this.cleanup.clearProtected(turnus.id, protectedCategories);
    }

    for (const fileId of new Set(fileIdsToRemove)) {
      await this.files.remove(fileId);
    }

    await this.cleanup.recordRun({
      turnusId: turnus.id,
      categories: body.categories,
      clearedByAdminId: actor.identity,
      clearedAt: now,
    });

    await this.audit.record(actor, {
      action: 'turnus.cleanup',
      target: { type: 'turnus', id: turnus.id },
      change: { before: null, after: { categories: body.categories } },
    });

    return this.preview(turnus.id);
  }

  /**
   * Check finished Turnusy of the current Organisation that have reached `endDate + 6 months` (Europe/Prague)
   * with `cleanup_reminder_sent_at IS NULL` and at least one default statutory category still holding data;
   * enqueue one reminder email per Owner and stamp `cleanup_reminder_sent_at`. Skipped while suspended.
   */
  public async sendDueCleanupReminders(): Promise<void> {
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);

    if (organisation.status === 'suspended') {
      return;
    }

    const now = this.clock.now();
    // Add 3 days to the SQL cutoff so month-end clamping (e.g. Aug 31 -> Feb 28) is never missed by SQL
    // before the exact Prague calendar check in `isCleanupReminderDue`.
    const maxEndDate = addDays(addMonths(pragueDateOf(now), -STATUTORY_RETENTION_MONTHS), 3);
    const dueTurnusy = (await this.cleanup.listTurnusyNeedingReminder(maxEndDate)).filter((turnus) =>
      isCleanupReminderDue(turnus.endDate, now),
    );

    if (dueTurnusy.length === 0) {
      return;
    }

    const ownerIds = await this.memberships.listOwnerIds();

    if (ownerIds.length === 0) {
      return;
    }

    for (const turnus of dueTurnusy) {
      const hasData = await this.hasDefaultStatutoryDataRemaining(turnus);
      // Stamp even when already clean so finished clean Turnusy are never re-scanned or decrypted hourly.
      const claimed = await this.cleanup.markReminderSent(turnus.id, now);

      if (!claimed || !hasData) {
        continue;
      }

      for (const ownerAdminId of ownerIds) {
        this.jobs.enqueue(turnusCleanupReminderJob, { turnusId: turnus.id, ownerAdminId });
      }
    }
  }

  /**
   * Build the 6-month cleanup reminder email for one Owner, or return null when the Turnus, Camp or Owner
   * membership no longer exists.
   * @param payload Turnus id and Owner admin id
   */
  public async reminderMessage(payload: {
    turnusId: string;
    ownerAdminId: string;
  }): Promise<{ to: string; props: TurnusCleanupReminderProps } | null> {
    const turnus = await this.turnusy.getById(payload.turnusId);

    if (turnus === null) {
      return null;
    }

    const camp = await this.camps.getById(turnus.campId);

    if (camp === null) {
      return null;
    }

    const membership = await this.memberships.getByOrganisationAndAdmin(
      this.unitOfWork.organisationId,
      payload.ownerAdminId,
    );

    if (membership === null || !membership.owner) {
      return null;
    }

    const owner = (await this.admins.listPeopleByIds([payload.ownerAdminId])).get(payload.ownerAdminId);

    if (owner === undefined) {
      return null;
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);

    return {
      to: owner.email,
      props: {
        organisation: organisation.displayName,
        camp: camp.name,
        turnus: turnus.name,
        endDate: czechDate(turnus.endDate),
        statutoryRetainUntil: czechDate(statutoryRetainUntil(turnus.endDate)),
        cleanupUrl: `${this.appUrl}/tabory?tabor=${camp.id}&sekce=turnusy`,
      },
    };
  }

  /**
   * Check whether a Turnus still holds data in any default 6-month statutory category, testing cheap SQL
   * counts first and decrypting sealed answers only when all cheap counts are zero.
   * @param turnus the Turnus
   */
  private async hasDefaultStatutoryDataRemaining(turnus: TurnusEntity): Promise<boolean> {
    const snapshot = await this.cleanup.loadSnapshot(turnus.id);

    if (
      snapshot.healthRecords > 0 ||
      snapshot.guardianUploads > 0 ||
      snapshot.internalDocuments > 0 ||
      snapshot.prihlasky > 0 ||
      snapshot.campHealthLog > 0
    ) {
      return true;
    }

    const { healthNoteCount, birthNumberCount } = await this.countEncryptedAnswerCategories(turnus.campId, snapshot);

    return healthNoteCount > 0 || birthNumberCount > 0;
  }

  /**
   * Compute per-category item counts for a Turnus, inspecting encrypted answer blobs to distinguish
   * health-sensitivity answers from birth numbers.
   * @param turnus the Turnus
   */
  private async computeCounts(turnus: TurnusEntity): Promise<CleanupCategoryCounts> {
    const snapshot = await this.cleanup.loadSnapshot(turnus.id);
    const { healthNoteCount, birthNumberCount } = await this.countEncryptedAnswerCategories(turnus.campId, snapshot);

    return {
      camp_letters: snapshot.campLetters,
      vedouci_vypis_scans: snapshot.vedouciVypisScans,
      health_records: snapshot.healthRecords,
      registration_health_note: healthNoteCount,
      guardian_uploads: snapshot.guardianUploads,
      internal_documents: snapshot.internalDocuments,
      prihlasky: snapshot.prihlasky,
      birth_numbers: birthNumberCount,
      camp_health_log: snapshot.campHealthLog,
      signed_consents: snapshot.signedConsents,
    };
  }

  /**
   * Count how many Registrations/Participants hold health-sensitivity answers vs `birthNumber` inside their
   * encrypted answer JSON blobs.
   * @param campId Camp id
   * @param snapshot loaded Turnus snapshot
   */
  private async countEncryptedAnswerCategories(
    campId: string,
    snapshot: TurnusCleanupSnapshot,
  ): Promise<{ healthNoteCount: number; birthNumberCount: number }> {
    if (snapshot.encryptedRegistrations.length === 0 && snapshot.encryptedParticipants.length === 0) {
      return { healthNoteCount: 0, birthNumberCount: 0 };
    }

    const cipher = await this.encryption.cipher();
    const published = await this.forms.listPublished(campId);
    const sensitive = sensitiveKeys(
      published.map(({ definition }) => definition),
      REGISTRATION_FIELD_CATALOGUE,
    );
    let healthNoteCount = 0;
    let birthNumberCount = 0;

    for (const row of snapshot.encryptedRegistrations) {
      const sealed = decryptSealedAnswers(cipher, row.encryptedAnswers);

      if (Object.keys(sealed).some((key) => isHealthAnswerKey(key, sensitive))) {
        healthNoteCount += 1;
      }
    }

    for (const row of snapshot.encryptedParticipants) {
      const sealed = decryptSealedAnswers(cipher, row.encryptedAnswers);
      const keys = Object.keys(sealed);

      if (keys.some((key) => isHealthAnswerKey(key, sensitive))) {
        healthNoteCount += 1;
      }

      if (Object.hasOwn(sealed, 'birthNumber')) {
        birthNumberCount += 1;
      }
    }

    return { healthNoteCount, birthNumberCount };
  }

  /**
   * Strip health-sensitivity answers and/or `birthNumber` from encrypted answers on Registrations and
   * Participants of a Turnus, resealing any remaining encrypted keys untouched.
   * @param campId Camp id
   * @param snapshot loaded Turnus snapshot
   * @param stripHealth whether to remove health-sensitivity answers
   * @param stripBirthNumbers whether to remove `birthNumber`
   */
  private async stripEncryptedAnswers(
    campId: string,
    snapshot: TurnusCleanupSnapshot,
    stripHealth: boolean,
    stripBirthNumbers: boolean,
  ): Promise<void> {
    if (snapshot.encryptedRegistrations.length === 0 && snapshot.encryptedParticipants.length === 0) {
      return;
    }

    const cipher = await this.encryption.cipher();
    const published = await this.forms.listPublished(campId);
    const sensitive = sensitiveKeys(
      published.map(({ definition }) => definition),
      REGISTRATION_FIELD_CATALOGUE,
    );
    const shouldDrop = (key: string) =>
      (stripHealth && isHealthAnswerKey(key, sensitive)) || (stripBirthNumbers && key === 'birthNumber');

    if (stripHealth) {
      for (const row of snapshot.encryptedRegistrations) {
        const sealed = decryptSealedAnswers(cipher, row.encryptedAnswers);
        const kept = Object.entries(sealed).filter(([key]) => !shouldDrop(key));

        if (kept.length !== Object.keys(sealed).length) {
          await this.cleanup.setRegistrationEncryptedAnswers(
            row.id,
            kept.length === 0 ? null : cipher.encrypt(JSON.stringify(Object.fromEntries(kept))),
          );
        }
      }
    }

    for (const row of snapshot.encryptedParticipants) {
      const sealed = decryptSealedAnswers(cipher, row.encryptedAnswers);
      const kept = Object.entries(sealed).filter(([key]) => !shouldDrop(key));

      if (kept.length !== Object.keys(sealed).length) {
        await this.cleanup.setParticipantEncryptedAnswers(
          row.id,
          kept.length === 0 ? null : cipher.encrypt(JSON.stringify(Object.fromEntries(kept))),
        );
      }
    }
  }
}
