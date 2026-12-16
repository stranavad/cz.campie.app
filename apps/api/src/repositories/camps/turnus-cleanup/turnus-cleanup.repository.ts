import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, inArray, isNotNull, isNull, lte, sql, type InferSelectModel } from 'drizzle-orm';

import { cleanupCategorySchema, type CleanupCategory } from '@repo/schema/camps';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import type { Encrypted } from '../../../core/encryption/cipher.ts';
import {
  admins,
  campLetters,
  campLetterShareLinks,
  consentSignatures,
  documentUploads,
  healthIncidents,
  healthRecordAttachments,
  healthRecords,
  internalDocuments,
  participants,
  participantTicks,
  registrations,
  turnusCleanups,
  turnusy,
  vedouciTurnusy,
} from '../../../db/schema.ts';
import { TurnusEntity } from '../turnus/turnus.entity.ts';

export type TurnusCleanupRow = InferSelectModel<typeof turnusCleanups>;

export interface TurnusCleanupHistoryItem {
  readonly id: string;
  readonly categories: CleanupCategory[];
  readonly clearedByAdminId: string;
  readonly clearedByFirstName: string | null;
  readonly clearedByLastName: string | null;
  readonly clearedByEmail: string | null;
  readonly clearedAt: Date;
}

export interface TurnusCleanupSnapshot {
  readonly participantIds: string[];
  readonly campLetters: number;
  readonly vedouciVypisScans: number;
  readonly healthRecords: number;
  readonly guardianUploads: number;
  readonly internalDocuments: number;
  readonly prihlasky: number;
  readonly campHealthLog: number;
  readonly signedConsents: number;
  readonly encryptedRegistrations: { readonly id: string; readonly encryptedAnswers: Encrypted }[];
  readonly encryptedParticipants: { readonly id: string; readonly encryptedAnswers: Encrypted }[];
}

export type ProtectedCleanupCategory = 'camp_health_log' | 'signed_consents';

// Data access for Post-Turnus cleanup: counting remaining records per category, executing category deletes,
// recording cleanup runs and tracking the 6-month reminder timestamp.
@Injectable()
export class TurnusCleanupRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List prior cleanup runs of a Turnus, newest first, with the admin who ran each one.
   * @param turnusId Turnus id
   */
  public async listHistory(turnusId: string): Promise<TurnusCleanupHistoryItem[]> {
    const rows = await this.unitOfWork.db
      .select({
        id: turnusCleanups.id,
        categories: turnusCleanups.categories,
        clearedByAdminId: turnusCleanups.clearedByAdminId,
        clearedByFirstName: admins.firstName,
        clearedByLastName: admins.lastName,
        clearedByEmail: admins.email,
        clearedAt: turnusCleanups.clearedAt,
      })
      .from(turnusCleanups)
      .leftJoin(admins, eq(admins.id, turnusCleanups.clearedByAdminId))
      .where(eq(turnusCleanups.turnusId, turnusId))
      .orderBy(desc(turnusCleanups.clearedAt), desc(turnusCleanups.id));

    return rows.map((row) => ({
      ...row,
      categories: row.categories.flatMap((category) => {
        const parsed = cleanupCategorySchema.safeParse(category);

        return parsed.success ? [parsed.data] : [];
      }),
    }));
  }

  /**
   * Record one completed Post-Turnus cleanup run.
   * @param input the Turnus, categories cleared, acting Owner and timestamp
   * @throws {Error} when the database returns no row
   */
  public async recordRun(input: {
    turnusId: string;
    categories: readonly CleanupCategory[];
    clearedByAdminId: string;
    clearedAt: Date;
  }): Promise<TurnusCleanupRow> {
    const [row] = await this.unitOfWork.db
      .insert(turnusCleanups)
      .values({
        organisationId: this.unitOfWork.organisationId,
        turnusId: input.turnusId,
        categories: [...input.categories],
        clearedByAdminId: input.clearedByAdminId,
        clearedAt: input.clearedAt,
      })
      .returning();

    if (row === undefined) {
      throw new Error('The Turnus cleanup run was not recorded');
    }

    return row;
  }

  /**
   * List the distinct cleanup categories that have been run on a Turnus.
   * @param turnusId Turnus id
   */
  public async listCleanedCategories(turnusId: string): Promise<Set<CleanupCategory>> {
    const rows = await this.unitOfWork.db
      .select({ categories: turnusCleanups.categories })
      .from(turnusCleanups)
      .where(eq(turnusCleanups.turnusId, turnusId));
    const cleaned = new Set<CleanupCategory>();

    for (const row of rows) {
      for (const category of row.categories) {
        const parsed = cleanupCategorySchema.safeParse(category);

        if (parsed.success) {
          cleaned.add(parsed.data);
        }
      }
    }

    return cleaned;
  }

  /**
   * List Turnusy of the current Organisation whose 6-month cleanup reminder has not been sent yet and whose
   * end date is on or before the SQL cutoff bound.
   * @param maxEndDate upper bound on `turnusy.end_date` (YYYY-MM-DD)
   */
  public async listTurnusyNeedingReminder(maxEndDate: string): Promise<TurnusEntity[]> {
    const rows = await this.unitOfWork.db
      .select()
      .from(turnusy)
      .where(and(isNull(turnusy.cleanupReminderSentAt), lte(turnusy.endDate, maxEndDate)));

    return rows.map((row) => new TurnusEntity(row));
  }

  /**
   * Atomically claim and mark a Turnus's 6-month cleanup reminder as sent so overlapping housekeeping runs
   * never send duplicate emails.
   * @param turnusId Turnus id
   * @param sentAt timestamp when the reminder check completed
   * @returns true when this call stamped the Turnus, false when another run already stamped it
   */
  public async markReminderSent(turnusId: string, sentAt: Date): Promise<boolean> {
    const updated = await this.unitOfWork.db
      .update(turnusy)
      .set({ cleanupReminderSentAt: sentAt })
      .where(and(eq(turnusy.id, turnusId), isNull(turnusy.cleanupReminderSentAt)))
      .returning({ id: turnusy.id });

    return updated.length > 0;
  }

  /**
   * Gather item counts and encrypted answer payloads for all cleanup categories of a Turnus.
   * @param turnusId Turnus id
   * @param options when `lock` is true, locks Registration and Participant rows `FOR UPDATE` so concurrent
   * edits cannot race answer stripping or file cleanup
   */
  public async loadSnapshot(turnusId: string, options?: { readonly lock?: boolean }): Promise<TurnusCleanupSnapshot> {
    const db = this.unitOfWork.db;
    const registrationQuery = db
      .select({
        id: registrations.id,
        encryptedAnswers: registrations.encryptedAnswers,
        erasedAt: registrations.erasedAt,
      })
      .from(registrations)
      .where(eq(registrations.turnusId, turnusId));
    const registrationRows = await (options?.lock === true ? registrationQuery.for('update') : registrationQuery);
    const registrationIds = registrationRows.map(({ id }) => id);
    const encryptedRegistrations = registrationRows.flatMap(({ id, encryptedAnswers, erasedAt }) =>
      erasedAt === null && encryptedAnswers !== null ? [{ id, encryptedAnswers }] : [],
    );

    const participantQuery =
      registrationIds.length === 0
        ? null
        : db
            .select({
              id: participants.id,
              prihlaskaFileId: participants.prihlaskaFileId,
              encryptedAnswers: participants.encryptedAnswers,
            })
            .from(participants)
            .where(inArray(participants.registrationId, registrationIds));
    const participantRows =
      participantQuery === null
        ? []
        : await (options?.lock === true ? participantQuery.for('update') : participantQuery);
    const participantIds = participantRows.map(({ id }) => id);
    const prihlasky = participantRows.filter(({ prihlaskaFileId }) => prihlaskaFileId !== null).length;
    const encryptedParticipants = participantRows.flatMap(({ id, encryptedAnswers }) =>
      encryptedAnswers !== null ? [{ id, encryptedAnswers }] : [],
    );

    const [letterCountRow] = await db
      .select({ total: count() })
      .from(campLetters)
      .where(eq(campLetters.turnusId, turnusId));
    const [shareLinkCountRow] =
      participantIds.length === 0
        ? [{ total: 0 }]
        : await db
            .select({ total: count() })
            .from(campLetterShareLinks)
            .where(
              and(
                inArray(campLetterShareLinks.participantId, participantIds),
                sql`NOT EXISTS (
                  SELECT 1 FROM camp_letters cl
                  WHERE cl.share_link_id = ${campLetterShareLinks.id}
                    AND cl.turnus_id <> ${turnusId}::uuid
                )`,
              ),
            );
    const [vypisCountRow] = await db
      .select({ total: count() })
      .from(vedouciTurnusy)
      .where(and(eq(vedouciTurnusy.turnusId, turnusId), isNotNull(vedouciTurnusy.vypisFileId)));
    const [incidentCountRow] = await db
      .select({ total: count() })
      .from(healthIncidents)
      .where(eq(healthIncidents.turnusId, turnusId));
    const [tickCountRow] = await db
      .select({ total: count() })
      .from(participantTicks)
      .where(eq(participantTicks.turnusId, turnusId));

    if (participantIds.length === 0) {
      return {
        participantIds,
        campLetters: (letterCountRow?.total ?? 0) + (shareLinkCountRow?.total ?? 0),
        vedouciVypisScans: vypisCountRow?.total ?? 0,
        healthRecords: 0,
        guardianUploads: 0,
        internalDocuments: 0,
        prihlasky: 0,
        campHealthLog: (incidentCountRow?.total ?? 0) + (tickCountRow?.total ?? 0),
        signedConsents: 0,
        encryptedRegistrations,
        encryptedParticipants,
      };
    }

    const [healthRecordsRow] = await db
      .select({ total: count() })
      .from(healthRecords)
      .where(inArray(healthRecords.participantId, participantIds));
    const [uploadsRow] = await db
      .select({ total: count() })
      .from(documentUploads)
      .where(
        and(
          inArray(documentUploads.participantId, participantIds),
          isNotNull(documentUploads.fileId),
          isNull(documentUploads.clearedAt),
        ),
      );
    const [internalRow] = await db
      .select({ total: count() })
      .from(internalDocuments)
      .where(inArray(internalDocuments.participantId, participantIds));
    const [consentsRow] = await db
      .select({ total: count() })
      .from(consentSignatures)
      .where(inArray(consentSignatures.participantId, participantIds));

    return {
      participantIds,
      campLetters: (letterCountRow?.total ?? 0) + (shareLinkCountRow?.total ?? 0),
      vedouciVypisScans: vypisCountRow?.total ?? 0,
      healthRecords: healthRecordsRow?.total ?? 0,
      guardianUploads: uploadsRow?.total ?? 0,
      internalDocuments: internalRow?.total ?? 0,
      prihlasky,
      campHealthLog: (incidentCountRow?.total ?? 0) + (tickCountRow?.total ?? 0),
      signedConsents: consentsRow?.total ?? 0,
      encryptedRegistrations,
      encryptedParticipants,
    };
  }

  /**
   * Delete Camp letters and share links for a Turnus, returning photo file ids to remove via FileService.
   * @param turnusId Turnus id
   * @param participantIds Participant ids in this Turnus
   */
  public async clearCampLetters(turnusId: string, participantIds: readonly string[]): Promise<string[]> {
    const db = this.unitOfWork.db;
    // Delete letters before share links so ON DELETE CASCADE never drops letters before photo file ids are captured.
    const deletedLetters = await db
      .delete(campLetters)
      .where(eq(campLetters.turnusId, turnusId))
      .returning({ fileId: campLetters.photoFileId });

    if (participantIds.length > 0) {
      // Only delete share links no longer referenced by any Camp letter of another Turnus, so a moved
      // Participant's historical letter in another Turnus is never cascade-deleted or orphaned.
      await db
        .delete(campLetterShareLinks)
        .where(
          and(
            inArray(campLetterShareLinks.participantId, [...participantIds]),
            sql`NOT EXISTS (SELECT 1 FROM camp_letters cl WHERE cl.share_link_id = ${campLetterShareLinks.id})`,
          ),
        );
    }

    return deletedLetters.flatMap(({ fileId }) => (fileId === null ? [] : [fileId]));
  }

  /**
   * Clear uploaded Vedoucí výpis scans for a Turnus while preserving verification metadata, returning
   * unreferenced scan file ids to remove via FileService.
   * @param turnusId Turnus id
   */
  public async clearVedouciVypisScans(turnusId: string): Promise<string[]> {
    const db = this.unitOfWork.db;
    const rows = await db
      .select({ id: vedouciTurnusy.id, fileId: vedouciTurnusy.vypisFileId })
      .from(vedouciTurnusy)
      .where(and(eq(vedouciTurnusy.turnusId, turnusId), isNotNull(vedouciTurnusy.vypisFileId)));

    if (rows.length === 0) {
      return [];
    }

    const rowIds = rows.map(({ id }) => id);
    const candidateFileIds = [...new Set(rows.flatMap(({ fileId }) => (fileId === null ? [] : [fileId])))];

    await db.update(vedouciTurnusy).set({ vypisFileId: null }).where(inArray(vedouciTurnusy.id, rowIds));

    if (candidateFileIds.length === 0) {
      return [];
    }

    const stillReferenced = new Set(
      (
        await db
          .select({ fileId: vedouciTurnusy.vypisFileId })
          .from(vedouciTurnusy)
          .where(inArray(vedouciTurnusy.vypisFileId, candidateFileIds))
      ).flatMap(({ fileId }) => (fileId === null ? [] : [fileId])),
    );

    return candidateFileIds.filter((fileId) => !stillReferenced.has(fileId));
  }

  /**
   * Delete Health records and their attachments for a Turnus's Participants, returning attachment file ids.
   * @param participantIds Participant ids in this Turnus
   */
  public async clearHealthRecords(participantIds: readonly string[]): Promise<string[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const db = this.unitOfWork.db;
    const recordIds = (
      await db
        .select({ id: healthRecords.id })
        .from(healthRecords)
        .where(inArray(healthRecords.participantId, [...participantIds]))
    ).map(({ id }) => id);

    if (recordIds.length === 0) {
      return [];
    }

    const deletedAttachments = await db
      .delete(healthRecordAttachments)
      .where(inArray(healthRecordAttachments.healthRecordId, recordIds))
      .returning({ fileId: healthRecordAttachments.fileId });

    await db.delete(healthRecords).where(inArray(healthRecords.id, recordIds));

    return deletedAttachments.map(({ fileId }) => fileId);
  }

  /**
   * Null stored file ids and stamp `cleared_at` on handed-in documents of a Turnus's Participants, keeping
   * checklist requirements satisfied as 'cleared'. Returns removed file ids.
   * @param participantIds Participant ids in this Turnus
   * @param clearedAt cleanup timestamp
   */
  public async clearGuardianUploads(participantIds: readonly string[], clearedAt: Date): Promise<string[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const db = this.unitOfWork.db;
    const rows = await db
      .select({ id: documentUploads.id, fileId: documentUploads.fileId })
      .from(documentUploads)
      .where(
        and(
          inArray(documentUploads.participantId, [...participantIds]),
          isNotNull(documentUploads.fileId),
          isNull(documentUploads.clearedAt),
        ),
      );

    if (rows.length === 0) {
      return [];
    }

    await db
      .update(documentUploads)
      .set({ fileId: null, clearedAt })
      .where(
        inArray(
          documentUploads.id,
          rows.map(({ id }) => id),
        ),
      );

    return rows.flatMap(({ fileId }) => (fileId === null ? [] : [fileId]));
  }

  /**
   * Delete Internal documents for a Turnus's Participants, returning their file ids.
   * @param participantIds Participant ids in this Turnus
   */
  public async clearInternalDocuments(participantIds: readonly string[]): Promise<string[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const deleted = await this.unitOfWork.db
      .delete(internalDocuments)
      .where(inArray(internalDocuments.participantId, [...participantIds]))
      .returning({ fileId: internalDocuments.fileId });

    return deleted.map(({ fileId }) => fileId);
  }

  /**
   * Null `prihlaska_file_id` on Participants of a Turnus, returning the removed file ids.
   * @param participantIds Participant ids in this Turnus
   */
  public async clearPrihlasky(participantIds: readonly string[]): Promise<string[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const db = this.unitOfWork.db;
    const rows = await db
      .select({ id: participants.id, fileId: participants.prihlaskaFileId })
      .from(participants)
      .where(and(inArray(participants.id, [...participantIds]), isNotNull(participants.prihlaskaFileId)));

    if (rows.length === 0) {
      return [];
    }

    await db
      .update(participants)
      .set({ prihlaskaFileId: null })
      .where(
        inArray(
          participants.id,
          rows.map(({ id }) => id),
        ),
      );

    return rows.flatMap(({ fileId }) => (fileId === null ? [] : [fileId]));
  }

  /**
   * List stored PDF file ids of signed Consents for a Turnus's Participants before protected deletion.
   * @param participantIds Participant ids in this Turnus
   */
  public async listSignedConsentFiles(participantIds: readonly string[]): Promise<string[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const rows = await this.unitOfWork.db
      .select({ fileId: consentSignatures.fileId })
      .from(consentSignatures)
      .where(and(inArray(consentSignatures.participantId, [...participantIds]), isNotNull(consentSignatures.fileId)));

    return rows.flatMap(({ fileId }) => (fileId === null ? [] : [fileId]));
  }

  /**
   * Delete append-only tables for selected protected categories (`camp_health_log`, `signed_consents`)
   * through the scoped `SECURITY DEFINER` function.
   * @param turnusId Turnus id
   * @param categories protected categories to clear
   */
  public async clearProtected(turnusId: string, categories: readonly ProtectedCleanupCategory[]): Promise<void> {
    if (categories.length === 0) {
      return;
    }

    const arrayLiteral = sql`ARRAY[${sql.join(
      categories.map((category) => sql`${category}`),
      sql`, `,
    )}]::text[]`;

    await this.unitOfWork.db.execute(sql`select cleanup_turnus_protected(${turnusId}::uuid, ${arrayLiteral})`);
  }

  /**
   * Update the resealed encrypted answers of a Registration after stripping health answers.
   * @param registrationId Registration id
   * @param encryptedAnswers resealed ciphertext, or null when no encrypted answers remain
   */
  public async setRegistrationEncryptedAnswers(
    registrationId: string,
    encryptedAnswers: Encrypted | null,
  ): Promise<void> {
    await this.unitOfWork.db
      .update(registrations)
      .set({ encryptedAnswers })
      .where(eq(registrations.id, registrationId));
  }

  /**
   * Update the resealed encrypted answers of a Participant after stripping health answers or birth numbers.
   * @param participantId Participant id
   * @param encryptedAnswers resealed ciphertext, or null when no encrypted answers remain
   */
  public async setParticipantEncryptedAnswers(
    participantId: string,
    encryptedAnswers: Encrypted | null,
  ): Promise<void> {
    await this.unitOfWork.db.update(participants).set({ encryptedAnswers }).where(eq(participants.id, participantId));
  }
}
