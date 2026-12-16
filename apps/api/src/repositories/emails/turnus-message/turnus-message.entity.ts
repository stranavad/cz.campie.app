import type { InferInsertModel, InferSelectModel } from 'drizzle-orm';

import type { TurnusMessage, TurnusMessageAudienceFilter } from '@repo/schema/emails';

import type { turnusMessages } from '../../../db/schema.ts';

export type TurnusMessageSelectModel = InferSelectModel<typeof turnusMessages>;
export type TurnusMessageInsertModel = InferInsertModel<typeof turnusMessages>;

export class TurnusMessageEntity {
  readonly id: string;
  readonly organisationId: string;
  readonly turnusId: string;
  readonly sentByAdminId: string | null;
  readonly audienceFilter: TurnusMessageAudienceFilter;
  readonly subject: string;
  readonly body: string;
  readonly recipientCount: number;
  readonly skippedUndeliverableCount: number;
  readonly sentAt: Date;

  constructor(row: TurnusMessageSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.turnusId = row.turnusId;
    this.sentByAdminId = row.sentByAdminId;
    this.audienceFilter = row.audienceFilter;
    this.subject = row.subject;
    this.body = row.body;
    this.recipientCount = row.recipientCount;
    this.skippedUndeliverableCount = row.skippedUndeliverableCount;
    this.sentAt = row.sentAt;
  }

  toDto(sentByAdminName: string | null, boardingPlaceLabel: string | null, oddilName: string | null): TurnusMessage {
    return {
      id: this.id,
      turnusId: this.turnusId,
      sentByAdminId: this.sentByAdminId,
      sentByAdminName,
      audienceFilter: this.audienceFilter,
      boardingPlaceLabel,
      oddilName,
      subject: this.subject,
      body: this.body,
      recipientCount: this.recipientCount,
      skippedUndeliverableCount: this.skippedUndeliverableCount,
      sentAt: this.sentAt.toISOString(),
    };
  }
}
