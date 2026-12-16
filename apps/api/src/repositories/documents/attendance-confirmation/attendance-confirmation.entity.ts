import type { InferSelectModel } from 'drizzle-orm';

import type { AttendanceConfirmation, GuardianAttendanceConfirmation } from '@repo/schema/documents';

import type { attendanceConfirmations } from '../../../db/schema.ts';

export type AttendanceConfirmationSelectModel = InferSelectModel<typeof attendanceConfirmations>;

export class AttendanceConfirmationEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly participantId: string;
  public readonly fromDate: string;
  public readonly toDate: string;
  public readonly amountCzk: number | null;
  public readonly note: string | null;
  public readonly issuedAt: Date;
  public readonly issuedByAdminId: string | null;
  public readonly updatedAt: Date;

  constructor(row: AttendanceConfirmationSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.participantId = row.participantId;
    this.fromDate = row.fromDate;
    this.toDate = row.toDate;
    this.amountCzk = row.amountCzk;
    this.note = row.note;
    this.issuedAt = row.issuedAt;
    this.issuedByAdminId = row.issuedByAdminId;
    this.updatedAt = row.updatedAt;
  }

  toDto(): AttendanceConfirmation {
    return {
      id: this.id,
      participantId: this.participantId,
      fromDate: this.fromDate,
      toDate: this.toDate,
      amountCzk: this.amountCzk,
      note: this.note,
      issuedAt: this.issuedAt.toISOString(),
      updatedAt: this.updatedAt.toISOString(),
    };
  }

  toGuardianDto(): GuardianAttendanceConfirmation {
    return {
      fromDate: this.fromDate,
      toDate: this.toDate,
      amountCzk: this.amountCzk,
      issuedAt: this.issuedAt.toISOString(),
      updatedAt: this.updatedAt.toISOString(),
    };
  }
}
