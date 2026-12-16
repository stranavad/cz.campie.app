import type { InferSelectModel } from 'drizzle-orm';

import type { FileLink } from '@repo/schema/files';
import type { OrganisationFullExport, OrganisationFullExportStatus } from '@repo/schema/organisations';

import type { organisationFullExports } from '../../../db/schema.ts';

export type OrganisationFullExportSelectModel = InferSelectModel<typeof organisationFullExports>;

export class OrganisationFullExportEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly requestedByAdminId: string;
  public readonly status: OrganisationFullExportStatus;
  public readonly fileId: string | null;
  public readonly sizeBytes: number | null;
  public readonly createdAt: Date;
  public readonly completedAt: Date | null;
  public readonly expiresAt: Date | null;

  constructor(row: OrganisationFullExportSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.requestedByAdminId = row.requestedByAdminId;
    this.status = row.status;
    this.fileId = row.fileId;
    this.sizeBytes = row.sizeBytes;
    this.createdAt = row.createdAt;
    this.completedAt = row.completedAt;
    this.expiresAt = row.expiresAt;
  }

  public toDto(file: FileLink | null, status: OrganisationFullExportStatus = this.status): OrganisationFullExport {
    return {
      id: this.id,
      status,
      sizeBytes: this.sizeBytes,
      createdAt: this.createdAt.toISOString(),
      completedAt: this.completedAt === null ? null : this.completedAt.toISOString(),
      expiresAt: this.expiresAt === null ? null : this.expiresAt.toISOString(),
      file,
    };
  }
}
