import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import {
  attendanceConfirmations,
  campLetters,
  campLetterShareLinks,
  claimedDiscountVerifications,
  consentSignatures,
  declarationAnswers,
  documentUploads,
  friendPreferences,
  generatedPdfJobs,
  guardianEmailChanges,
  healthRecordAttachments,
  healthRecords,
  internalDocuments,
  invoiceRequests,
  oddilAssignments,
  oddilNotes,
  participants,
  registrationAccessEmails,
  registrationGuardians,
  registrations,
} from '../../../db/schema.ts';

// What erasing a Registration deletes and blanks across its tables, leaving the accounting tombstone:
// the Registration's Turnus and Variable symbol, its Participants as "Smazáno", price lines, Price
// adjustments, the payment ledger and the Invoice request.
@Injectable()
export class ErasureRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List every stored file of a Registration's Participants: Přihlášky, handed-in documents, Internal
   * documents and signed Consents.
   * @param participantIds the Registration's Participant ids
   */
  public async listFilesOf(participantIds: readonly string[]): Promise<string[]> {
    if (participantIds.length === 0) {
      return [];
    }

    const ids = [...participantIds];
    const db = this.unitOfWork.db;
    const prihlasky = await db
      .select({ fileId: participants.prihlaskaFileId })
      .from(participants)
      .where(and(inArray(participants.id, ids), isNotNull(participants.prihlaskaFileId)));
    const uploads = await db
      .select({ fileId: documentUploads.fileId })
      .from(documentUploads)
      .where(and(inArray(documentUploads.participantId, ids), isNotNull(documentUploads.fileId)));
    const internal = await db
      .select({ fileId: internalDocuments.fileId })
      .from(internalDocuments)
      .where(inArray(internalDocuments.participantId, ids));
    const signed = await db
      .select({ fileId: consentSignatures.fileId })
      .from(consentSignatures)
      .where(and(inArray(consentSignatures.participantId, ids), isNotNull(consentSignatures.fileId)));
    const healthAttachments = await db
      .select({ fileId: healthRecordAttachments.fileId })
      .from(healthRecordAttachments)
      .innerJoin(healthRecords, eq(healthRecords.id, healthRecordAttachments.healthRecordId))
      .where(inArray(healthRecords.participantId, ids));

    return [...prihlasky, ...uploads, ...internal, ...signed, ...healthAttachments].flatMap(({ fileId }) =>
      fileId === null ? [] : [fileId],
    );
  }

  /**
   * Delete and blank a Registration's personal data, leaving its tombstone; the protected tables are erased
   * by the database function made for it.
   * @param registrationId Registration id
   * @param turnusId the Registration's Turnus id (also sweeps Turnus-level printouts that could hold this family)
   * @param participantIds its Participant ids
   * @param erasedAt when
   * @returns file ids of deleted PDF jobs and Camp letter photos (collected atomically under DELETE row locks
   * so an in-flight PDF worker or concurrent photo upload racing this erasure cannot leave an orphaned file behind)
   */
  public async erase(
    registrationId: string,
    turnusId: string,
    participantIds: readonly string[],
    erasedAt: Date,
  ): Promise<string[]> {
    const db = this.unitOfWork.db;
    const ids = [...participantIds];
    const turnusPrintouts = and(eq(generatedPdfJobs.turnusId, turnusId), isNull(generatedPdfJobs.participantId));
    const guardianJobs = and(
      eq(generatedPdfJobs.requestedByActorKind, 'guardian'),
      eq(generatedPdfJobs.requestedByActorId, registrationId),
    );
    let deletedPdfJobs: { fileId: string | null }[];
    let deletedLetterPhotos: { fileId: string | null }[] = [];

    if (ids.length > 0) {
      await db.delete(attendanceConfirmations).where(inArray(attendanceConfirmations.participantId, ids));
      deletedLetterPhotos = await db
        .delete(campLetters)
        .where(inArray(campLetters.participantId, ids))
        .returning({ fileId: campLetters.photoFileId });
      await db.delete(campLetterShareLinks).where(inArray(campLetterShareLinks.participantId, ids));
      await db.delete(claimedDiscountVerifications).where(inArray(claimedDiscountVerifications.participantId, ids));
      await db.delete(documentUploads).where(inArray(documentUploads.participantId, ids));
      await db.delete(internalDocuments).where(inArray(internalDocuments.participantId, ids));
      await db.delete(healthRecords).where(inArray(healthRecords.participantId, ids));
      await db.delete(oddilAssignments).where(inArray(oddilAssignments.participantId, ids));
      await db
        .delete(friendPreferences)
        .where(or(inArray(friendPreferences.participantId, ids), inArray(friendPreferences.friendParticipantId, ids)));
      await db.delete(oddilNotes).where(inArray(oddilNotes.participantId, ids));
      deletedPdfJobs = await db
        .delete(generatedPdfJobs)
        .where(or(inArray(generatedPdfJobs.participantId, ids), guardianJobs, turnusPrintouts))
        .returning({ fileId: generatedPdfJobs.fileId });
    } else {
      deletedPdfJobs = await db
        .delete(generatedPdfJobs)
        .where(or(guardianJobs, turnusPrintouts))
        .returning({ fileId: generatedPdfJobs.fileId });
    }

    // Marked erased first: the protected function acts on nothing else.
    await db
      .update(registrations)
      .set({ answers: {}, encryptedAnswers: null, erasedAt })
      .where(eq(registrations.id, registrationId));
    await db.execute(sql`select erase_registration_protected(${registrationId})`);
    await db.delete(declarationAnswers).where(eq(declarationAnswers.registrationId, registrationId));
    await db.delete(guardianEmailChanges).where(eq(guardianEmailChanges.registrationId, registrationId));
    await db.delete(registrationAccessEmails).where(eq(registrationAccessEmails.registrationId, registrationId));
    await db.delete(registrationGuardians).where(eq(registrationGuardians.registrationId, registrationId));
    // The Invoice request is accounting; only its note may name a person.
    await db.update(invoiceRequests).set({ note: null }).where(eq(invoiceRequests.registrationId, registrationId));
    await db
      .update(participants)
      .set({
        firstName: 'Smazáno',
        lastName: '',
        birthDate: null,
        answers: {},
        encryptedAnswers: null,
        prihlaskaFileId: null,
      })
      .where(eq(participants.registrationId, registrationId));

    return [...deletedPdfJobs, ...deletedLetterPhotos].flatMap(({ fileId }) => (fileId === null ? [] : [fileId]));
  }
}
