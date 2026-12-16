import type { InferInsertModel, InferSelectModel } from 'drizzle-orm';

import type { campLetterShareLinks } from '../../../db/schema.ts';

export type CampLetterShareLinkSelectModel = InferSelectModel<typeof campLetterShareLinks>;
export type CampLetterShareLinkInsertModel = InferInsertModel<typeof campLetterShareLinks>;

export class CampLetterShareLinkEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly participantId: string;
  public readonly tokenHash: string;
  public readonly createdByEmail: string;
  public readonly revokedAt: Date | null;
  public readonly createdAt: Date;

  constructor(row: CampLetterShareLinkSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.participantId = row.participantId;
    this.tokenHash = row.tokenHash;
    this.createdByEmail = row.createdByEmail;
    this.revokedAt = row.revokedAt;
    this.createdAt = row.createdAt;
  }
}
