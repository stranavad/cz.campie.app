import { Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { ORGANISATION_STATUSES, type OrganisationStatus } from '@repo/schema/organisations';

import { UnitOfWork } from '../../../core/database/unit-of-work.ts';
import { apiKeys } from '../../../db/schema.ts';
import { ApiKeyEntity, type ApiKeyInsertModel } from './api-key.entity.ts';

export type CreateApiKey = Omit<ApiKeyInsertModel, 'id' | 'organisationId' | 'lastUsedAt' | 'revokedAt'>;
export type UpdateApiKey = Partial<Pick<ApiKeyInsertModel, 'name' | 'allowedReturnOrigins'>>;

export interface ApiKeyAuthLookup {
  readonly id: string;
  readonly organisationId: string;
  readonly name: string;
  readonly allowedReturnOrigins: readonly string[];
  readonly revokedAt: Date | null;
  readonly lastUsedAt: Date | null;
  readonly organisationStatus: OrganisationStatus;
}

const nullableTimestamp = z
  .union([
    z.date(),
    z
      .string()
      .transform((value) => new Date(value))
      .refine((date) => !Number.isNaN(date.getTime()), 'invalid_timestamp'),
  ])
  .nullable();

const lookupRowSchema = z.object({
  id: z.uuid(),
  organisation_id: z.uuid(),
  name: z.string(),
  allowed_return_origins: z.array(z.string()),
  revoked_at: nullableTimestamp,
  last_used_at: nullableTimestamp,
  organisation_status: z.enum(ORGANISATION_STATUSES),
});

const executeResultSchema = z.object({
  rows: z.array(z.unknown()),
});

@Injectable()
export class ApiKeyRepository {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  /**
   * List all API keys of the current Organisation, newest first.
   */
  public async list(): Promise<ApiKeyEntity[]> {
    const rows = await this.unitOfWork.db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt), desc(apiKeys.id));

    return rows.map((row) => new ApiKeyEntity(row));
  }

  /**
   * Get an API key of the current Organisation by id.
   * @param id API key id
   */
  public async getById(id: string): Promise<ApiKeyEntity | null> {
    const [row] = await this.unitOfWork.db.select().from(apiKeys).where(eq(apiKeys.id, id));

    return row === undefined ? null : new ApiKeyEntity(row);
  }

  /**
   * Get an API key of the current Organisation by id, or throw if missing.
   * @param id API key id
   * @throws {NotFoundException} when no API key has this id in the current Organisation
   */
  public async getByIdOrThrow(id: string): Promise<ApiKeyEntity> {
    const entity = await this.getById(id);

    if (entity === null) {
      throw new NotFoundException();
    }

    return entity;
  }

  /**
   * Store a new API key in the current Organisation.
   * @param input key fields including SHA-256 hash and display prefix
   * @throws {Error} when the database returns no row
   */
  public async create(input: CreateApiKey): Promise<ApiKeyEntity> {
    const [row] = await this.unitOfWork.db
      .insert(apiKeys)
      .values({ ...input, organisationId: this.unitOfWork.organisationId })
      .returning();

    if (row === undefined) {
      throw new Error('The API key was not created');
    }

    return new ApiKeyEntity(row);
  }

  /**
   * Update mutable metadata on an API key of the current Organisation.
   * @param id API key id
   * @param input updated name and/or allowed return origins
   * @throws {NotFoundException} when no API key has this id in the current Organisation
   */
  public async update(id: string, input: UpdateApiKey): Promise<ApiKeyEntity> {
    const [row] = await this.unitOfWork.db.update(apiKeys).set(input).where(eq(apiKeys.id, id)).returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new ApiKeyEntity(row);
  }

  /**
   * Permanently mark an API key of the current Organisation as revoked.
   * @param id API key id
   * @param revokedAt revocation instant
   * @throws {NotFoundException} when no API key has this id in the current Organisation
   */
  public async revoke(id: string, revokedAt: Date): Promise<ApiKeyEntity> {
    const [row] = await this.unitOfWork.db.update(apiKeys).set({ revokedAt }).where(eq(apiKeys.id, id)).returning();

    if (row === undefined) {
      throw new NotFoundException();
    }

    return new ApiKeyEntity(row);
  }

  /**
   * Record the last-used timestamp of an API key only when unset or older than the throttle cutoff.
   * @param id API key id
   * @param now current instant
   * @param cutoff oldest timestamp that still skips updating
   */
  public async touchLastUsed(id: string, now: Date, cutoff: Date): Promise<void> {
    await this.unitOfWork.db
      .update(apiKeys)
      .set({ lastUsedAt: now })
      .where(and(eq(apiKeys.id, id), or(isNull(apiKeys.lastUsedAt), lte(apiKeys.lastUsedAt, cutoff))));
  }

  /**
   * Resolve an API key and its Organisation's approval status by SHA-256 key hash before entering any
   * Organisation unit of work.
   * @param keyHash hex SHA-256 digest of the Bearer token
   */
  public async lookupByHash(keyHash: string): Promise<ApiKeyAuthLookup | null> {
    const raw: unknown = await this.unitOfWork.db.execute(
      sql`select id, organisation_id, name, allowed_return_origins, revoked_at, last_used_at, organisation_status from lookup_api_key_by_hash(${keyHash})`,
    );
    const parsedResult = executeResultSchema.parse(raw);
    const first = parsedResult.rows[0];

    if (first === undefined) {
      return null;
    }

    const row = lookupRowSchema.parse(first);

    return {
      id: row.id,
      organisationId: row.organisation_id,
      name: row.name,
      allowedReturnOrigins: row.allowed_return_origins,
      revokedAt: row.revoked_at,
      lastUsedAt: row.last_used_at,
      organisationStatus: row.organisation_status,
    };
  }
}
