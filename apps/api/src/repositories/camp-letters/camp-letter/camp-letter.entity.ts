import type { InferInsertModel, InferSelectModel } from 'drizzle-orm';

import type { CampLetterStatus, CampLetterWriterKind } from '@repo/schema/camp-letters';

import type { Encrypted } from '../../../core/encryption/cipher.ts';
import type { campLetters } from '../../../db/schema.ts';

export type CampLetterSelectModel = InferSelectModel<typeof campLetters>;
export type CampLetterInsertModel = InferInsertModel<typeof campLetters>;

export class CampLetterEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly turnusId: string;
  public readonly participantId: string;
  public readonly targetDeliveryDate: string;
  public readonly status: CampLetterStatus;
  public readonly writerKind: CampLetterWriterKind;
  public readonly writerEmail: string;
  public readonly shareLinkId: string | null;
  public readonly shareWriterTokenHash: string | null;
  public readonly encryptedPayload: Encrypted;
  public readonly photoFileId: string | null;
  public readonly printedAt: Date | null;
  public readonly printedByAdminId: string | null;
  public readonly printBatchId: string | null;
  public readonly declinedAt: Date | null;
  public readonly declinedByAdminId: string | null;
  public readonly encryptedDeclineReason: Encrypted | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  constructor(row: CampLetterSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.turnusId = row.turnusId;
    this.participantId = row.participantId;
    this.targetDeliveryDate = row.targetDeliveryDate;
    this.status = row.status;
    this.writerKind = row.writerKind;
    this.writerEmail = row.writerEmail;
    this.shareLinkId = row.shareLinkId;
    this.shareWriterTokenHash = row.shareWriterTokenHash;
    this.encryptedPayload = row.encryptedPayload;
    this.photoFileId = row.photoFileId;
    this.printedAt = row.printedAt;
    this.printedByAdminId = row.printedByAdminId;
    this.printBatchId = row.printBatchId;
    this.declinedAt = row.declinedAt;
    this.declinedByAdminId = row.declinedByAdminId;
    this.encryptedDeclineReason = row.encryptedDeclineReason;
    this.createdAt = row.createdAt;
    this.updatedAt = row.updatedAt;
  }
}
