import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  API_KEY_DISPLAY_PREFIX_LENGTH,
  API_KEY_PREFIX,
  normalizeReturnOrigins,
  type ApiKey,
  type ApiKeyErrorCode,
  type CreateApiKeyBody,
  type CreatedApiKey,
  type UpdateApiKeyBody,
} from '@repo/schema/organisations';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { ApiKeyRepository } from '../../../../repositories/organisations/api-key/api-key.repository.ts';

const SECRET_ENTROPY_BYTES = 32;

@Injectable()
export class ApiKeyService {
  private readonly allowLocalhostHttp: boolean;

  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    this.allowLocalhostHttp = config.get('APP_ENV', { infer: true }) !== 'production';
  }

  /**
   * List all API keys of the current Organisation (metadata only, newest first).
   */
  public async list(): Promise<ApiKey[]> {
    const keys = await this.apiKeys.list();

    return keys.map((key) => key.toDto());
  }

  /**
   * Create a named API key for the current Organisation, returning the plaintext secret once and
   * recording an audit entry without the secret or hash.
   * @param actor Owner performing the action
   * @param adminId admin id of the Owner creating the key
   * @param body name and optional allowed return origins
   */
  public async create(actor: Actor, adminId: string, body: CreateApiKeyBody): Promise<CreatedApiKey> {
    const allowedReturnOrigins = this.validateOrigins(body.allowedReturnOrigins);
    const secret = `${API_KEY_PREFIX}${randomBytes(SECRET_ENTROPY_BYTES).toString('base64url')}`;
    const keyPrefix = secret.slice(0, API_KEY_DISPLAY_PREFIX_LENGTH);
    const keyHash = createHash('sha256').update(secret).digest('hex');

    const created = await this.apiKeys.create({
      name: body.name,
      keyPrefix,
      keyHash,
      allowedReturnOrigins,
      createdAt: this.clock.now(),
      createdByAdminId: adminId,
    });

    await this.audit.record(actor, {
      action: 'api_key.create',
      target: { type: 'api_key', id: created.id },
      change: { before: null, after: created.toAuditRow() },
    });

    return { ...created.toDto(), secret };
  }

  /**
   * Update the name and/or allowed return origins of an active API key.
   * @param actor Owner performing the action
   * @param id API key id
   * @param body updated fields
   * @throws {ConflictException} api_key_revoked when the key has already been revoked
   */
  public async update(actor: Actor, id: string, body: UpdateApiKeyBody): Promise<ApiKey> {
    const before = await this.apiKeys.getByIdOrThrow(id);

    if (before.revokedAt !== null) {
      const code: ApiKeyErrorCode = 'api_key_revoked';

      throw new ConflictException({ code, message: 'A revoked API key cannot be edited' });
    }

    const allowedReturnOrigins =
      body.allowedReturnOrigins === undefined ? undefined : this.validateOrigins(body.allowedReturnOrigins);

    const after = await this.apiKeys.update(id, {
      ...(body.name === undefined ? {} : { name: body.name }),
      ...(allowedReturnOrigins === undefined ? {} : { allowedReturnOrigins }),
    });

    await this.audit.record(actor, {
      action: 'api_key.update',
      target: { type: 'api_key', id: after.id },
      change: { before: before.toAuditRow(), after: after.toAuditRow() },
    });

    return after.toDto();
  }

  /**
   * Permanently revoke an active API key.
   * @param actor Owner performing the action
   * @param id API key id
   * @throws {ConflictException} api_key_revoked when the key has already been revoked
   */
  public async revoke(actor: Actor, id: string): Promise<ApiKey> {
    const before = await this.apiKeys.getByIdOrThrow(id);

    if (before.revokedAt !== null) {
      const code: ApiKeyErrorCode = 'api_key_revoked';

      throw new ConflictException({ code, message: 'The API key is already revoked' });
    }

    const after = await this.apiKeys.revoke(id, this.clock.now());

    await this.audit.record(actor, {
      action: 'api_key.revoke',
      target: { type: 'api_key', id: after.id },
      change: { before: before.toAuditRow(), after: after.toAuditRow() },
    });

    return after.toDto();
  }

  /**
   * Validate and canonicalize allowed return origins for the active environment.
   * @param origins raw origin list
   * @throws {BadRequestException} api_key_origin_invalid when any origin is malformed or disallowed
   */
  private validateOrigins(origins: readonly string[]): string[] {
    const result = normalizeReturnOrigins(origins, { allowLocalhostHttp: this.allowLocalhostHttp });

    if (!result.ok) {
      const code: ApiKeyErrorCode = 'api_key_origin_invalid';

      throw new BadRequestException({
        code,
        message: 'Allowed return origins must be pure https origins',
        fields: { allowedReturnOrigins: code },
      });
    }

    return result.origins;
  }
}
