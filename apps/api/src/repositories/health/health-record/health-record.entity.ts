import type { InferSelectModel } from 'drizzle-orm';

import type { HealthRecordRowStatus, HealthRecordSource } from '@repo/schema/health';

import type { Encrypted } from '../../../core/encryption/cipher.ts';
import type { healthRecordAttachments, healthRecords } from '../../../db/schema.ts';

export type HealthRecordSelectModel = InferSelectModel<typeof healthRecords>;
export type HealthRecordAttachmentSelectModel = InferSelectModel<typeof healthRecordAttachments>;

export class HealthRecordEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly participantId: string;
  public readonly formVersionId: string;
  public readonly status: HealthRecordRowStatus;
  public readonly source: HealthRecordSource;
  public readonly version: number;
  public readonly encryptedPayload: Encrypted;
  public readonly encryptedReopenNote: Encrypted | null;
  public readonly completedAt: Date | null;
  public readonly updatedAt: Date;

  constructor(row: HealthRecordSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.participantId = row.participantId;
    this.formVersionId = row.formVersionId;
    this.status = row.status;
    this.source = row.source;
    this.version = row.version;
    this.encryptedPayload = row.encryptedPayload;
    this.encryptedReopenNote = row.encryptedReopenNote;
    this.completedAt = row.completedAt;
    this.updatedAt = row.updatedAt;
  }
}

export class HealthRecordAttachmentEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly healthRecordId: string;
  public readonly fileId: string;
  public readonly encryptedLabel: Encrypted | null;
  public readonly uploadedAt: Date;
  public readonly uploadedByActor: string;

  constructor(row: HealthRecordAttachmentSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.healthRecordId = row.healthRecordId;
    this.fileId = row.fileId;
    this.encryptedLabel = row.encryptedLabel;
    this.uploadedAt = row.uploadedAt;
    this.uploadedByActor = row.uploadedByActor;
  }
}
