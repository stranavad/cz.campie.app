import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';

import type {
  CreateWebhookBody,
  ListWebhookDeliveriesQuery,
  UpdateWebhookBody,
  Webhook,
  WebhookDeliveryPage,
  WebhookErrorCode,
  WebhookWithSecret,
} from '@repo/schema/organisations';
import { czechDateTime } from '@repo/schema/shared';
import {
  MAX_WEBHOOKS_PER_ORGANISATION,
  validateWebhookCustomHeaders,
  validateWebhookUrl,
  WEBHOOK_DELIVERY_RETENTION_DAYS,
  WEBHOOK_SECRET_DISPLAY_PREFIX_LENGTH,
  WEBHOOK_SECRET_PREFIX,
  WEBHOOK_SECRET_ROTATION_WINDOW_MS,
  type WebhookCustomHeader,
} from '@repo/schema/webhooks';

import type { MemberAccess } from '../../../../core/access/permission.ts';
import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import type { JobPayload } from '../../../../core/jobs/job.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { MembershipRepository } from '../../../../repositories/admins/membership/membership.repository.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { WebhookDeliveryRepository } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.repository.ts';
import type { WebhookEntity } from '../../../../repositories/organisations/webhook/webhook.entity.ts';
import { WebhookRepository } from '../../../../repositories/organisations/webhook/webhook.repository.ts';
import type { WebhookSensitiveEnabledEmailProps } from '../webhook-sensitive-enabled.email.tsx';
import { sendWebhookSensitiveEnabledAlertJob } from '../webhook.jobs.ts';

const SECRET_ENTROPY_BYTES = 32;
const DAY_MS = 24 * 60 * 60 * 1000;

function generateSigningSecret(): { readonly secret: string; readonly secretPrefix: string } {
  const secret = `${WEBHOOK_SECRET_PREFIX}${randomBytes(SECRET_ENTROPY_BYTES).toString('base64')}`;

  return {
    secret,
    secretPrefix: secret.slice(0, WEBHOOK_SECRET_DISPLAY_PREFIX_LENGTH),
  };
}

function formatAdminLabel(admin: { firstName: string | null; lastName: string | null; email: string }): string {
  const fullName = [admin.firstName, admin.lastName]
    .filter((part): part is string => part !== null && part.trim() !== '')
    .join(' ');

  return fullName === '' ? admin.email : `${fullName} (${admin.email})`;
}

function isOnlyDisablingUpdate(body: UpdateWebhookBody): boolean {
  return (
    body.enabled === false &&
    body.name === undefined &&
    body.url === undefined &&
    body.campIds === undefined &&
    body.events === undefined &&
    body.payloadLevel === undefined &&
    body.includeDownloadUrls === undefined &&
    body.customHeaders === undefined
  );
}

function retentionCutoff(now: Date): Date {
  return new Date(now.getTime() - WEBHOOK_DELIVERY_RETENTION_DAYS * DAY_MS);
}

function requireExternalTransferAck(acknowledged: boolean | undefined): void {
  if (acknowledged !== true) {
    const code: WebhookErrorCode = 'webhook_external_transfer_ack_required';

    throw new BadRequestException({
      code,
      message: 'Explicit external transfer acknowledgment is required for full payloads or download URLs',
      fields: { acknowledgeExternalTransfer: code },
    });
  }
}

@Injectable()
export class WebhookService {
  constructor(
    private readonly webhooks: WebhookRepository,
    private readonly deliveries: WebhookDeliveryRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly memberships: MembershipRepository,
    private readonly admins: AdminRepository,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * List all Webhooks of the current Organisation with metadata and latest delivery summary.
   */
  public async list(): Promise<Webhook[]> {
    const now = this.clock.now();
    const list = await this.webhooks.list();
    const latestByWebhook = await this.deliveries.listLatestByWebhookIds(
      list.map((webhook) => webhook.id),
      retentionCutoff(now),
    );

    return list.map((webhook) => webhook.toDto(now, latestByWebhook.get(webhook.id)?.toLastDelivery() ?? null));
  }

  /**
   * Create a new Organisation-scoped Webhook, returning the plaintext whsec_... signing secret once,
   * auditing the creation, and alerting all Owners whenever full payloads or download URLs are enabled.
   * @param actor Owner or authorized Support operator
   * @param adminId acting admin id
   * @param member acting member access scope
   * @param body Webhook configuration
   * @throws {ConflictException} webhook_limit_reached when the Organisation already has 10 Webhooks
   * @throws {ForbiddenException} health_permission_required when Support access enables full without health
   * @throws {BadRequestException} when URL, headers, campIds, or external-transfer ack are invalid
   */
  public async create(
    actor: Actor,
    adminId: string,
    member: MemberAccess,
    body: CreateWebhookBody,
  ): Promise<WebhookWithSecret> {
    if (body.payloadLevel === 'full') {
      this.requireHealthForSupportFull(member);
    }

    const validatedUrl = this.validateUrl(body.url);
    const validatedHeaders = this.validateHeaders(body.customHeaders);
    const includeDownloadUrls = body.includeDownloadUrls;
    const sensitiveEnabled = body.payloadLevel === 'full' || includeDownloadUrls;

    if (sensitiveEnabled) {
      requireExternalTransferAck(body.acknowledgeExternalTransfer);
    }

    // Lock the Organisation row to enforce the 10-Webhook cap cleanly under concurrency.
    await this.organisations.getByIdForUpdate(this.unitOfWork.organisationId);

    if ((await this.webhooks.countAll()) >= MAX_WEBHOOKS_PER_ORGANISATION) {
      const code: WebhookErrorCode = 'webhook_limit_reached';

      throw new ConflictException({
        code,
        message: `At most ${MAX_WEBHOOKS_PER_ORGANISATION} Webhooks are allowed per Organisation`,
      });
    }

    await this.verifyCampOwnership(body.campIds);

    const now = this.clock.now();
    const { secret, secretPrefix } = generateSigningSecret();
    const cipher = await this.encryption.cipher();
    const secretEncrypted = cipher.encrypt(secret);
    const customHeadersEncrypted =
      validatedHeaders.length > 0 ? cipher.encrypt(JSON.stringify(validatedHeaders)) : null;
    const customHeaderNames = validatedHeaders.map((header) => header.name);

    const created = await this.webhooks.create({
      name: body.name,
      url: validatedUrl.url,
      enabled: body.enabled,
      campIds: body.campIds,
      events: body.events,
      payloadLevel: body.payloadLevel,
      includeDownloadUrls,
      secretPrefix,
      secretEncrypted,
      customHeadersEncrypted,
      customHeaderNames,
      createdAt: now,
      updatedAt: now,
      createdByAdminId: adminId,
    });

    await this.audit.record(actor, {
      action: 'webhook.create',
      target: { type: 'webhook', id: created.id },
      change: { before: null, after: created.toAuditRow() },
      encryptedFields: customHeadersEncrypted !== null ? ['secret', 'customHeaders'] : ['secret'],
    });

    if (sensitiveEnabled) {
      await this.enqueueSensitiveAlert(
        actor,
        adminId,
        created.id,
        body.payloadLevel === 'full',
        includeDownloadUrls,
        now,
      );
    }

    return {
      webhook: created.toDto(now, null),
      secret,
    };
  }

  /**
   * Update a Webhook's settings. Re-enabling resets consecutiveFailures and autoPausedAt.
   * Newly enabling full payloads or download URLs requires explicit acknowledgment and alerts all Owners.
   * @param actor Owner or authorized Support operator
   * @param adminId acting admin id
   * @param member acting member access scope
   * @param webhookId Webhook id
   * @param body fields to update
   * @throws {ForbiddenException} health_permission_required when Support access edits/enables full without health
   * @throws {BadRequestException} when URL, headers, campIds, or external-transfer ack are invalid
   */
  public async update(
    actor: Actor,
    adminId: string,
    member: MemberAccess,
    webhookId: string,
    body: UpdateWebhookBody,
  ): Promise<Webhook> {
    const before = await this.webhooks.getByIdOrThrow(webhookId);
    const nextPayloadLevel = body.payloadLevel ?? before.payloadLevel;

    // Prevent a Support operator without Health permission from enabling full or redirecting/modifying an
    // existing full Webhook (pausing an active full Webhook or downgrading away from full stays allowed).
    if (nextPayloadLevel === 'full' && !isOnlyDisablingUpdate(body)) {
      this.requireHealthForSupportFull(member);
    }

    const validatedUrl = body.url === undefined ? undefined : this.validateUrl(body.url);
    const validatedHeaders = body.customHeaders === undefined ? undefined : this.validateHeaders(body.customHeaders);

    if (body.campIds !== undefined) {
      await this.verifyCampOwnership(body.campIds);
    }

    const nextIncludeDownloadUrls = body.includeDownloadUrls ?? before.includeDownloadUrls;
    const newlyEnabledFull = before.payloadLevel !== 'full' && nextPayloadLevel === 'full';
    const newlyEnabledDownloadUrls = !before.includeDownloadUrls && nextIncludeDownloadUrls;

    if (newlyEnabledFull || newlyEnabledDownloadUrls) {
      requireExternalTransferAck(body.acknowledgeExternalTransfer);
    }

    const now = this.clock.now();
    const reenabling = body.enabled === true && !before.enabled;
    const cipher = validatedHeaders === undefined ? null : await this.encryption.cipher();
    const customHeadersEncrypted =
      validatedHeaders === undefined
        ? undefined
        : validatedHeaders.length > 0 && cipher !== null
          ? cipher.encrypt(JSON.stringify(validatedHeaders))
          : null;
    const customHeaderNames =
      validatedHeaders === undefined ? undefined : validatedHeaders.map((header) => header.name);
    const customHeadersChanged =
      validatedHeaders !== undefined && (validatedHeaders.length > 0 || before.customHeadersEncrypted !== null);

    const after = await this.webhooks.update(webhookId, {
      ...(body.name === undefined ? {} : { name: body.name }),
      ...(validatedUrl === undefined ? {} : { url: validatedUrl.url }),
      ...(body.enabled === undefined ? {} : { enabled: body.enabled }),
      ...(body.campIds === undefined ? {} : { campIds: body.campIds }),
      ...(body.events === undefined ? {} : { events: body.events }),
      ...(body.payloadLevel === undefined ? {} : { payloadLevel: body.payloadLevel }),
      ...(body.includeDownloadUrls === undefined ? {} : { includeDownloadUrls: nextIncludeDownloadUrls }),
      ...(customHeadersEncrypted === undefined ? {} : { customHeadersEncrypted }),
      ...(customHeaderNames === undefined ? {} : { customHeaderNames }),
      ...(reenabling ? { consecutiveFailures: 0, autoPausedAt: null } : {}),
      updatedAt: now,
    });

    await this.audit.record(actor, {
      action: 'webhook.update',
      target: { type: 'webhook', id: after.id },
      change: { before: before.toAuditRow(), after: after.toAuditRow() },
      ...(customHeadersChanged ? { encryptedFields: ['customHeaders'] } : {}),
    });

    if (newlyEnabledFull || newlyEnabledDownloadUrls) {
      await this.enqueueSensitiveAlert(actor, adminId, after.id, newlyEnabledFull, newlyEnabledDownloadUrls, now);
    }

    return this.presentWithLastDelivery(after, now);
  }

  /**
   * Delete a Webhook, cancelling any pending or retrying deliveries cleanly and auditing the removal.
   * @param actor Owner or authorized Support operator
   * @param webhookId Webhook id
   */
  public async remove(actor: Actor, webhookId: string): Promise<void> {
    const before = await this.webhooks.getByIdOrThrow(webhookId);
    const now = this.clock.now();

    await this.deliveries.cancelPendingByWebhook(webhookId, now);
    await this.webhooks.remove(webhookId);

    await this.audit.record(actor, {
      action: 'webhook.delete',
      target: { type: 'webhook', id: before.id },
      change: { before: before.toAuditRow(), after: null },
    });
  }

  /**
   * Rotate the signing secret, keeping the current secret valid as previous_secret_encrypted for 24 hours.
   * Returns the new plaintext whsec_... secret once.
   * @param actor Owner or authorized Support operator
   * @param member acting member access scope
   * @param webhookId Webhook id
   * @throws {ForbiddenException} health_permission_required when Support access rotates a full Webhook without health
   */
  public async rotateSecret(actor: Actor, member: MemberAccess, webhookId: string): Promise<WebhookWithSecret> {
    const before = await this.webhooks.getByIdOrThrow(webhookId);

    if (before.payloadLevel === 'full') {
      this.requireHealthForSupportFull(member);
    }

    const now = this.clock.now();
    const { secret, secretPrefix } = generateSigningSecret();
    const cipher = await this.encryption.cipher();
    const secretEncrypted = cipher.encrypt(secret);
    const previousSecretExpiresAt = new Date(now.getTime() + WEBHOOK_SECRET_ROTATION_WINDOW_MS);

    const after = await this.webhooks.update(webhookId, {
      secretPrefix,
      secretEncrypted,
      previousSecretEncrypted: before.secretEncrypted,
      previousSecretExpiresAt,
      updatedAt: now,
    });

    await this.audit.record(actor, {
      action: 'webhook.secret_rotate',
      target: { type: 'webhook', id: after.id },
      change: { before: before.toAuditRow(), after: after.toAuditRow() },
      encryptedFields: ['secret', 'previousSecret'],
    });

    return {
      webhook: await this.presentWithLastDelivery(after, now),
      secret,
    };
  }

  /**
   * Immediately revoke the previous signing secret during a rotation window.
   * @param actor Owner or authorized Support operator
   * @param member acting member access scope
   * @param webhookId Webhook id
   * @throws {ForbiddenException} health_permission_required when Support access revokes on a full Webhook without health
   * @throws {ConflictException} webhook_previous_secret_absent when no previous signing secret is active
   */
  public async revokePreviousSecret(actor: Actor, member: MemberAccess, webhookId: string): Promise<Webhook> {
    const before = await this.webhooks.getByIdOrThrow(webhookId);

    if (before.payloadLevel === 'full') {
      this.requireHealthForSupportFull(member);
    }

    if (before.previousSecretEncrypted === null) {
      const code: WebhookErrorCode = 'webhook_previous_secret_absent';

      throw new ConflictException({ code, message: 'No previous signing secret is present to revoke' });
    }

    const now = this.clock.now();

    const after = await this.webhooks.update(webhookId, {
      previousSecretEncrypted: null,
      previousSecretExpiresAt: null,
      updatedAt: now,
    });

    await this.audit.record(actor, {
      action: 'webhook.previous_secret_revoke',
      target: { type: 'webhook', id: after.id },
      change: { before: before.toAuditRow(), after: after.toAuditRow() },
      encryptedFields: ['previousSecret'],
    });

    return this.presentWithLastDelivery(after, now);
  }

  /**
   * List a paginated slice of the 14-day metadata-only Delivery log for one Webhook.
   * @param webhookId Webhook id
   * @param query optional status, eventType, limit and cursor filters
   */
  public async listDeliveries(webhookId: string, query: ListWebhookDeliveriesQuery): Promise<WebhookDeliveryPage> {
    await this.webhooks.getByIdOrThrow(webhookId);

    const now = this.clock.now();
    const rows = await this.deliveries.listPage(webhookId, {
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.eventType === undefined ? {} : { eventType: query.eventType }),
      ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
      since: retentionCutoff(now),
      limit: query.limit + 1,
    });

    const page = rows.slice(0, query.limit);
    const nextCursor = rows.length > query.limit ? (page.at(-1)?.id ?? null) : null;

    return {
      deliveries: page.map((delivery) => delivery.toDto()),
      nextCursor,
    };
  }

  /**
   * Assemble fresh-from-DB template props for the Owner sensitive-Webhook alert email job.
   * @param payload IDs-only job payload
   */
  public async sensitiveEnabledAlertNotice(
    payload: JobPayload<typeof sendWebhookSensitiveEnabledAlertJob>,
  ): Promise<{ readonly to: string; readonly props: WebhookSensitiveEnabledEmailProps } | null> {
    const organisation = await this.organisations.getById(this.unitOfWork.organisationId);
    const people = await this.admins.listPeopleByIds([payload.recipientId, payload.actorAdminId]);
    const webhook = await this.webhooks.getById(payload.webhookId);
    const recipient = people.get(payload.recipientId) ?? null;
    const actorAdmin = people.get(payload.actorAdminId) ?? null;

    if (organisation === null || recipient === null) {
      return null;
    }

    const actorBase = actorAdmin === null ? 'Neznámý uživatel' : formatAdminLabel(actorAdmin);
    const actorLabel = payload.actorKind === 'operator' ? `${actorBase} (podpora platformy)` : actorBase;

    const flags: string[] = [];

    if (payload.enabledFull) {
      flags.push('Plný obsah včetně citlivých a zdravotních údajů');
    }

    if (payload.enabledDownloadUrls) {
      flags.push('Dočasné odkazy ke stažení souborů (platnost 15 min)');
    }

    const validatedUrl = webhook === null ? null : validateWebhookUrl(webhook.url);

    return {
      to: recipient.email,
      props: {
        organisation: organisation.displayName,
        actor: actorLabel,
        webhookName: webhook?.name ?? 'Smazaný webhook',
        targetHost: validatedUrl?.ok === true ? validatedUrl.host : 'neznámý server',
        enabledFlags: flags.join(', '),
        occurredAt: czechDateTime(payload.occurredAt),
      },
    };
  }

  /**
   * Refuse a Platform operator under Support access from enabling or modifying full Webhook payloads
   * unless their active grant also includes the Health permission area.
   * @param member acting member access scope
   * @throws {ForbiddenException} health_permission_required
   */
  private requireHealthForSupportFull(member: MemberAccess): void {
    if (member.support !== undefined && !member.support.areas.includes('health')) {
      const code: WebhookErrorCode = 'health_permission_required';

      throw new ForbiddenException({
        code,
        message: 'Support access requires the Health permission area to enable full Webhook payloads',
      });
    }
  }

  /**
   * Validate an outbound Webhook target URL strictly.
   * @param url raw URL string
   * @throws {BadRequestException} webhook_url_invalid
   */
  private validateUrl(url: string): { readonly url: string; readonly host: string } {
    const result = validateWebhookUrl(url);

    if (!result.ok) {
      const code: WebhookErrorCode = 'webhook_url_invalid';

      throw new BadRequestException({
        code,
        message: `Webhook URL rejected: ${result.code}`,
        fields: { url: result.code },
      });
    }

    return result;
  }

  /**
   * Validate write-only custom headers strictly.
   * @param headers raw custom header inputs
   * @throws {BadRequestException} webhook_headers_invalid
   */
  private validateHeaders(headers: readonly WebhookCustomHeader[]): WebhookCustomHeader[] {
    const result = validateWebhookCustomHeaders(headers);

    if (!result.ok) {
      const code: WebhookErrorCode = 'webhook_headers_invalid';

      throw new BadRequestException({
        code,
        message: `Webhook custom headers rejected: ${result.code}`,
        fields: { customHeaders: result.code },
      });
    }

    return result.headers;
  }

  /**
   * Verify every Camp id in the optional filter belongs to the current Organisation.
   * @param campIds optional Camp id filter
   * @throws {BadRequestException} webhook_camp_not_found
   */
  private async verifyCampOwnership(campIds: readonly string[] | null): Promise<void> {
    if (campIds === null) {
      return;
    }

    const found = await this.camps.listByIds(campIds);

    if (found.length !== campIds.length) {
      const code: WebhookErrorCode = 'webhook_camp_not_found';

      throw new BadRequestException({
        code,
        message: 'One or more Camp ids do not belong to this Organisation',
        fields: { campIds: code },
      });
    }
  }

  /**
   * Enqueue an Owner alert email job (IDs-only payload) for every Owner of the current Organisation.
   * @param actor initiating actor
   * @param adminId acting admin id
   * @param webhookId target Webhook id
   * @param enabledFull whether full payload level was enabled
   * @param enabledDownloadUrls whether download URLs were enabled
   * @param now current instant
   */
  private async enqueueSensitiveAlert(
    actor: Actor,
    adminId: string,
    webhookId: string,
    enabledFull: boolean,
    enabledDownloadUrls: boolean,
    now: Date,
  ): Promise<void> {
    const ownerIds = await this.memberships.listOwnerIds();
    const actorKind = actor.kind === 'operator' ? 'operator' : 'admin';
    const occurredAt = now.toISOString();

    for (const recipientId of ownerIds) {
      this.jobs.enqueue(sendWebhookSensitiveEnabledAlertJob, {
        recipientId,
        webhookId,
        actorAdminId: adminId,
        actorKind,
        enabledFull,
        enabledDownloadUrls,
        occurredAt,
      });
    }
  }

  /**
   * Shape one Webhook with its latest delivery within the 14-day window.
   * @param webhook Webhook entity
   * @param now current instant
   */
  private async presentWithLastDelivery(webhook: WebhookEntity, now: Date): Promise<Webhook> {
    const latest = await this.deliveries.listLatestByWebhookIds([webhook.id], retentionCutoff(now));

    return webhook.toDto(now, latest.get(webhook.id)?.toLastDelivery() ?? null);
  }
}
