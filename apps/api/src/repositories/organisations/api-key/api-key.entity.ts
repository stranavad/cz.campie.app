import type { InferInsertModel, InferSelectModel } from 'drizzle-orm';

import type { ApiKey } from '@repo/schema/organisations';

import type { apiKeys } from '../../../db/schema.ts';

export type ApiKeySelectModel = InferSelectModel<typeof apiKeys>;
export type ApiKeyInsertModel = InferInsertModel<typeof apiKeys>;

// Metadata-only snapshot of an API key for audit logs; never holds keyHash or plaintext secret.
export interface ApiKeyAuditRow {
  readonly name: string;
  readonly keyPrefix: string;
  readonly allowedReturnOrigins: string[];
  readonly revokedAt: Date | null;
}

export class ApiKeyEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly name: string;
  public readonly keyPrefix: string;
  public readonly allowedReturnOrigins: string[];
  public readonly lastUsedAt: Date | null;
  public readonly revokedAt: Date | null;
  public readonly createdAt: Date;
  public readonly createdByAdminId: string | null;

  constructor(row: ApiKeySelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.name = row.name;
    this.keyPrefix = row.keyPrefix;
    this.allowedReturnOrigins = row.allowedReturnOrigins;
    this.lastUsedAt = row.lastUsedAt;
    this.revokedAt = row.revokedAt;
    this.createdAt = row.createdAt;
    this.createdByAdminId = row.createdByAdminId;
  }

  toDto(): ApiKey {
    return {
      id: this.id,
      name: this.name,
      keyPrefix: this.keyPrefix,
      allowedReturnOrigins: this.allowedReturnOrigins,
      lastUsedAt: this.lastUsedAt?.toISOString() ?? null,
      revokedAt: this.revokedAt?.toISOString() ?? null,
      createdAt: this.createdAt.toISOString(),
    };
  }

  toAuditRow(): ApiKeyAuditRow {
    return {
      name: this.name,
      keyPrefix: this.keyPrefix,
      allowedReturnOrigins: this.allowedReturnOrigins,
      revokedAt: this.revokedAt,
    };
  }
}
