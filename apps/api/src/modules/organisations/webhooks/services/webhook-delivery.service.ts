import { randomBytes } from 'node:crypto';
import { ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError } from 'bullmq';
import { z } from 'zod';

import type {
  TestWebhookBody,
  TestWebhookResponse,
  WebhookDelivery,
  WebhookErrorCode,
} from '@repo/schema/organisations';
import { czechDateTime, type RequestLimitErrorCode } from '@repo/schema/shared';
import {
  validateWebhookUrl,
  type WebhookCustomHeader,
  type WebhookDeliveryErrorCode,
  type WebhookDeliveryStatus,
  type WebhookEventType,
  type WebhookPayloadLevel,
} from '@repo/schema/webhooks';

import type { MemberAccess } from '../../../../core/access/permission.ts';
import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService, type AuditActor } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { webhookBackoffDelay, type JobPayload } from '../../../../core/jobs/job.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { buildWebhookHeaders, signStandardWebhook } from '../../../../core/ports/webhook-sender/signing.ts';
import { WebhookSender, type WebhookSendResult } from '../../../../core/ports/webhook-sender/webhook-sender.port.ts';
import { RateLimiter, type RateLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import { AdminRepository } from '../../../../repositories/admins/admin/admin.repository.ts';
import { MembershipRepository } from '../../../../repositories/admins/membership/membership.repository.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import type { WebhookDeliveryEntity } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.entity.ts';
import { WebhookDeliveryRepository } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.repository.ts';
import type { WebhookEntity } from '../../../../repositories/organisations/webhook/webhook.entity.ts';
import { WebhookRepository } from '../../../../repositories/organisations/webhook/webhook.repository.ts';
import type { WebhookAutoPausedEmailProps } from '../webhook-auto-paused.email.tsx';
import { deliverWebhookJob, MAX_WEBHOOK_DELIVERY_ATTEMPTS, sendWebhookAutoPausedAlertJob } from '../webhook.jobs.ts';
import { WebhookPayloadAssemblerService } from './webhook-payload-assembler.service.ts';

const AUTO_PAUSE_CONSECUTIVE_FAILURES = 20;
const AUTO_PAUSE_WINDOW_MS = 72 * 60 * 60 * 1000;

const storedCustomHeadersSchema = z.array(
  z.object({
    name: z.string(),
    value: z.string(),
  }),
);

/**
 * Generate an RFC 9562 UUIDv7 using the provided timestamp and cryptographically random bits.
 * @param now timestamp to encode in the top 48 bits
 */
export function generateUuidV7(now: Date): string {
  const bytes = randomBytes(16);
  const ms = BigInt(now.getTime());

  bytes[0] = Number((ms >> 40n) & 0xffn);
  bytes[1] = Number((ms >> 32n) & 0xffn);
  bytes[2] = Number((ms >> 24n) & 0xffn);
  bytes[3] = Number((ms >> 16n) & 0xffn);
  bytes[4] = Number((ms >> 8n) & 0xffn);
  bytes[5] = Number(ms & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = bytes.toString('hex');

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function throttled(): HttpException {
  const code: RequestLimitErrorCode = 'requests_throttled';

  return new HttpException({ code, message: 'Too many requests, try later' }, HttpStatus.TOO_MANY_REQUESTS);
}

function auditTargetOf(
  delivery: Pick<
    WebhookDeliveryEntity,
    'eventType' | 'registrationId' | 'targetType' | 'targetId' | 'eventMetadata' | 'webhookId'
  >,
): { readonly type: 'registration' | 'participant' | 'webhook'; readonly id: string } {
  if (delivery.eventType === 'webhook.test') {
    return { type: 'webhook', id: delivery.webhookId };
  }

  if (delivery.targetType === 'participant') {
    return { type: 'participant', id: delivery.targetId };
  }

  if (delivery.eventMetadata?.participantId !== undefined) {
    return { type: 'participant', id: delivery.eventMetadata.participantId };
  }

  if (delivery.registrationId !== null) {
    return { type: 'registration', id: delivery.registrationId };
  }

  if (delivery.targetType === 'registration') {
    return { type: 'registration', id: delivery.targetId };
  }

  return { type: 'webhook', id: delivery.webhookId };
}

interface OutboundWebhookPayload {
  readonly eventId: string;
  readonly eventType: WebhookEventType;
  readonly url: string;
  readonly rawBody: string;
  readonly secret: string;
  readonly previousSecret: string | null;
  readonly customHeaders: readonly WebhookCustomHeader[];
}

interface PreparedDelivery extends OutboundWebhookPayload {
  readonly deliveryId: string;
  readonly auditTarget: { readonly type: 'registration' | 'participant' | 'webhook'; readonly id: string };
  readonly payloadLevel: WebhookPayloadLevel;
  readonly includedDownloadUrls: boolean;
  readonly webhookId: string;
  readonly webhookName: string;
}

@Injectable()
export class WebhookDeliveryService {
  private readonly testWebhookLimit: RateLimit;
  private readonly testOrganisationLimit: RateLimit;
  private readonly redeliverOrganisationLimit: RateLimit;

  constructor(
    private readonly webhooks: WebhookRepository,
    private readonly deliveries: WebhookDeliveryRepository,
    private readonly organisations: OrganisationRepository,
    private readonly memberships: MembershipRepository,
    private readonly admins: AdminRepository,
    private readonly assembler: WebhookPayloadAssemblerService,
    private readonly encryption: EncryptionService,
    private readonly sender: WebhookSender,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly jobs: JobQueue,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    const limits = config.get('requestLimits', { infer: true });
    this.testWebhookLimit = limits.webhookTest.webhook;
    this.testOrganisationLimit = limits.webhookTest.organisation;
    this.redeliverOrganisationLimit = limits.webhookRedeliver;
  }

  /**
   * Execute one asynchronous BullMQ delivery attempt across three phases so no PostgreSQL transaction
   * is ever held open during outbound HTTPS I/O.
   * @param organisationId Organisation owning the delivery
   * @param payload IDs-only BullMQ job payload
   * @throws {UnrecoverableError} on non-retryable SSRF blocks or exhausted retry attempts
   * @throws {Error} on retryable failures so BullMQ schedules the next backoff attempt
   */
  public async deliver(organisationId: string, payload: JobPayload<typeof deliverWebhookJob>): Promise<void> {
    // Phase 1 (short UoW): load state, assemble & validate fresh payload, decrypt credentials.
    const prepared = await this.unitOfWork.run(organisationId, async (): Promise<PreparedDelivery | null> => {
      const delivery = await this.deliveries.getById(payload.deliveryId);

      if (
        delivery === null ||
        delivery.status === 'delivered' ||
        delivery.status === 'cancelled' ||
        delivery.status === 'failed'
      ) {
        return null;
      }

      const now = this.clock.now();
      const organisation = await this.organisations.getById(organisationId);
      const webhook = await this.webhooks.getById(delivery.webhookId);

      if (organisation === null || organisation.status !== 'approved' || webhook === null || !webhook.enabled) {
        await this.markCancelled(delivery, now);

        return null;
      }

      const assembled = await this.assembler.assemble(delivery, webhook, organisation);

      if (assembled.status === 'erased') {
        await this.markCancelled(delivery, now);

        return null;
      }

      const credentials = await this.decryptCredentials(webhook, now);

      return {
        deliveryId: delivery.id,
        eventId: delivery.eventId,
        eventType: delivery.eventType,
        auditTarget: auditTargetOf(delivery),
        payloadLevel: delivery.payloadLevel,
        includedDownloadUrls: delivery.includedDownloadUrls,
        webhookId: webhook.id,
        webhookName: webhook.name,
        url: webhook.url,
        rawBody: assembled.rawBody,
        secret: credentials.secret,
        previousSecret: credentials.previousSecret,
        customHeaders: credentials.customHeaders,
      };
    });

    if (prepared === null) {
      return;
    }

    // Phase 2 (strictly outside any DB transaction): sign body and call WebhookSender port.
    const result = await this.signAndSend(prepared);

    // Phase 3 (short UoW): record metadata-only outcome, permanent Audit entry, and circuit breaker state.
    const nextAction = await this.unitOfWork.run(
      organisationId,
      async (): Promise<'done' | 'retry' | 'unrecoverable'> => {
        const delivery = await this.deliveries.getById(prepared.deliveryId);

        // If Erasure or Webhook cancellation ran while Phase 2 HTTP I/O was in flight, do not overwrite
        // `cancelled`, do not schedule retries, and do not increment failure/auto-pause counters.
        if (delivery === null || delivery.status === 'cancelled') {
          return 'done';
        }

        // Lock the Webhook row so concurrent workers never lose failure counts or emit duplicate auto-pauses.
        const webhook = await this.webhooks.getByIdForUpdate(prepared.webhookId);
        const now = this.clock.now();
        const attempt = delivery.attempts + 1;
        const auditActor: AuditActor =
          payload.initiatedByAdminId !== undefined
            ? {
                kind: payload.initiatedByKind ?? 'admin',
                identity: payload.initiatedByAdminId,
                ipAddress: null,
              }
            : { kind: 'system' };
        const auditTarget = prepared.auditTarget;

        if (result.ok) {
          await this.deliveries.updateOutcome(delivery.id, {
            status: 'delivered',
            attempts: attempt,
            httpStatus: result.httpStatus,
            latencyMs: result.latencyMs,
            errorCode: null,
            responseSnippet: result.responseSnippet,
            nextRetryAt: null,
            completedAt: now,
          });

          if (webhook !== null && webhook.consecutiveFailures > 0) {
            await this.webhooks.update(webhook.id, { consecutiveFailures: 0, updatedAt: now });
          }

          await this.recordDeliveryAudit(auditActor, 'webhook.deliver', auditTarget, {
            webhookId: prepared.webhookId,
            webhookName: prepared.webhookName,
            eventId: prepared.eventId,
            eventType: prepared.eventType,
            httpStatus: result.httpStatus,
            errorCode: null,
            attempt,
            status: 'delivered',
            payloadLevel: prepared.payloadLevel,
            includedDownloadUrls: prepared.includedDownloadUrls,
          });

          return 'done';
        }

        const nonRetryable = result.errorCode === 'ssrf_blocked' || result.errorCode === 'redirect_blocked';
        const exhausted = nonRetryable || attempt >= MAX_WEBHOOK_DELIVERY_ATTEMPTS;

        if (!exhausted) {
          const retryDelayMs = webhookBackoffDelay(attempt);

          await this.deliveries.updateOutcome(delivery.id, {
            status: 'retrying',
            attempts: attempt,
            httpStatus: result.httpStatus,
            latencyMs: result.latencyMs,
            errorCode: result.errorCode,
            responseSnippet: result.responseSnippet,
            nextRetryAt: new Date(now.getTime() + retryDelayMs),
            completedAt: null,
          });

          await this.recordDeliveryAudit(auditActor, 'webhook.deliver', auditTarget, {
            webhookId: prepared.webhookId,
            webhookName: prepared.webhookName,
            eventId: prepared.eventId,
            eventType: prepared.eventType,
            httpStatus: result.httpStatus,
            errorCode: result.errorCode,
            attempt,
            status: 'retrying',
            payloadLevel: prepared.payloadLevel,
            includedDownloadUrls: prepared.includedDownloadUrls,
          });

          return 'retry';
        }

        await this.deliveries.updateOutcome(delivery.id, {
          status: 'failed',
          attempts: attempt,
          httpStatus: result.httpStatus,
          latencyMs: result.latencyMs,
          errorCode: result.errorCode,
          responseSnippet: result.responseSnippet,
          nextRetryAt: null,
          completedAt: now,
        });

        await this.recordDeliveryAudit(auditActor, 'webhook.deliver', auditTarget, {
          webhookId: prepared.webhookId,
          webhookName: prepared.webhookName,
          eventId: prepared.eventId,
          eventType: prepared.eventType,
          httpStatus: result.httpStatus,
          errorCode: result.errorCode,
          attempt,
          status: 'failed',
          payloadLevel: prepared.payloadLevel,
          includedDownloadUrls: prepared.includedDownloadUrls,
        });

        if (webhook !== null) {
          await this.recordFailureAndMaybeAutoPause(webhook, now);
        }

        return 'unrecoverable';
      },
    );

    if (nextAction === 'unrecoverable') {
      throw new UnrecoverableError(
        `Webhook delivery ${prepared.deliveryId} failed permanently (${result.errorCode ?? 'unknown'})`,
      );
    }

    if (nextAction === 'retry') {
      throw new Error(`Webhook delivery ${prepared.deliveryId} failed (${result.errorCode ?? 'http_error'}), retrying`);
    }
  }

  /**
   * Synchronously send a signed test event (clearly fake sample payload) outside any DB transaction,
   * record a Delivery log row and permanent `webhook.test` Audit entry, and return immediate feedback.
   * @param organisationId resolved Organisation id
   * @param actor acting Owner or authorized Support operator
   * @param webhookId Webhook id
   * @param body optional eventType to simulate (defaults to 'webhook.test')
   * @throws {HttpException} 429 requests_throttled when per-Webhook or per-Organisation limit is exceeded
   */
  public async sendTest(
    organisationId: string,
    actor: Actor,
    webhookId: string,
    body: TestWebhookBody,
  ): Promise<TestWebhookResponse> {
    const byHook = await this.rateLimiter.take(this.testWebhookLimit, webhookId);

    if (byHook === null) {
      throw throttled();
    }

    if ((await this.rateLimiter.take(this.testOrganisationLimit, organisationId)) === null) {
      await byHook.release();

      throw throttled();
    }

    // Phase 1 (short UoW): load Webhook & Organisation, build fake sample, decrypt signing credentials.
    const prepared = await this.unitOfWork.run(organisationId, async () => {
      const webhook = await this.webhooks.getByIdOrThrow(webhookId);
      const organisation = await this.organisations.getById(organisationId);

      if (organisation === null) {
        throw new Error('Current Organisation not found');
      }

      const now = this.clock.now();
      const eventId = generateUuidV7(now);
      const envelope = this.assembler.assembleTestEnvelope(webhook, organisation, body.eventType, eventId, now);
      const rawBody = JSON.stringify(envelope);
      const credentials = await this.decryptCredentials(webhook, now);

      return {
        eventId,
        eventType: body.eventType,
        webhookId: webhook.id,
        webhookName: webhook.name,
        url: webhook.url,
        payloadLevel: webhook.payloadLevel,
        includeDownloadUrls: webhook.includeDownloadUrls,
        rawBody,
        secret: credentials.secret,
        previousSecret: credentials.previousSecret,
        customHeaders: credentials.customHeaders,
      };
    });

    // Phase 2 (strictly outside any DB transaction): sign & send via WebhookSender port.
    const result = await this.signAndSend(prepared);

    // Phase 3 (short UoW): persist Delivery log row and permanent metadata-only webhook.test Audit entry.
    const delivery = await this.unitOfWork.run(organisationId, async () => {
      const now = this.clock.now();
      const status: WebhookDeliveryStatus = result.ok ? 'delivered' : 'failed';
      const created = await this.deliveries.create({
        webhookId: prepared.webhookId,
        eventId: prepared.eventId,
        eventType: prepared.eventType,
        actorKind: 'admin',
        actorSource: null,
        campId: null,
        registrationId: null,
        targetType: 'webhook',
        targetId: prepared.webhookId,
        eventMetadata: null,
        payloadLevel: prepared.payloadLevel,
        includedDownloadUrls: prepared.includeDownloadUrls,
        status,
        attempts: 1,
        httpStatus: result.httpStatus,
        latencyMs: result.latencyMs,
        errorCode: result.errorCode,
        responseSnippet: result.responseSnippet,
        nextRetryAt: null,
        completedAt: now,
        createdAt: now,
      });

      await this.recordDeliveryAudit(
        actor,
        'webhook.test',
        { type: 'webhook', id: prepared.webhookId },
        {
          webhookId: prepared.webhookId,
          webhookName: prepared.webhookName,
          eventId: prepared.eventId,
          eventType: prepared.eventType,
          httpStatus: result.httpStatus,
          errorCode: result.errorCode,
          attempt: 1,
          status,
          payloadLevel: prepared.payloadLevel,
          includedDownloadUrls: prepared.includeDownloadUrls,
        },
      );

      return created;
    });

    return {
      ok: result.ok,
      deliveryId: delivery.id,
      eventId: prepared.eventId,
      eventType: prepared.eventType,
      httpStatus: result.httpStatus,
      latencyMs: result.latencyMs,
      errorCode: result.errorCode,
      responseSnippet: result.responseSnippet,
    };
  }

  /**
   * Enqueue a fresh asynchronous redelivery attempt for an existing Delivery log entry, rebuilding the
   * payload fresh from PostgreSQL.
   * @param actor acting Owner or authorized Support operator
   * @param adminId acting admin id
   * @param member acting member access scope
   * @param webhookId Webhook id
   * @param deliveryId existing Delivery log entry id
   * @throws {HttpException} 429 requests_throttled when rate limit is exceeded
   * @throws {ForbiddenException} health_permission_required when Support access redelivers a full Webhook without health
   * @throws {ConflictException} organisation_not_approved, webhook_disabled, or target_erased
   */
  public async redeliver(
    actor: Actor,
    adminId: string,
    member: MemberAccess,
    webhookId: string,
    deliveryId: string,
  ): Promise<WebhookDelivery> {
    if ((await this.rateLimiter.take(this.redeliverOrganisationLimit, this.unitOfWork.organisationId)) === null) {
      throw throttled();
    }

    const webhook = await this.webhooks.getByIdOrThrow(webhookId);

    if (webhook.payloadLevel === 'full' && member.support !== undefined && !member.support.areas.includes('health')) {
      const code: WebhookErrorCode = 'health_permission_required';

      throw new ForbiddenException({
        code,
        message: 'Support access requires the Health permission area to redeliver a full Webhook',
      });
    }

    const organisation = await this.organisations.getById(this.unitOfWork.organisationId);

    if (organisation === null || organisation.status !== 'approved') {
      const code: WebhookErrorCode = 'organisation_not_approved';

      throw new ConflictException({ code, message: 'Webhooks only deliver while the Organisation is approved' });
    }

    if (!webhook.enabled) {
      const code: WebhookErrorCode = 'webhook_disabled';

      throw new ConflictException({ code, message: 'Enable the Webhook before redelivering' });
    }

    const original = await this.deliveries.getByWebhookAndIdOrThrow(webhookId, deliveryId);

    if (await this.assembler.isTargetErased(original)) {
      const code: WebhookErrorCode = 'target_erased';

      throw new ConflictException({ code, message: 'The target Registration was Erased and cannot be redelivered' });
    }

    const now = this.clock.now();
    const fresh = await this.deliveries.create({
      webhookId: webhook.id,
      eventId: original.eventId,
      eventType: original.eventType,
      actorKind: original.actorKind,
      actorSource: original.actorSource,
      campId: original.campId,
      registrationId: original.registrationId,
      targetType: original.targetType,
      targetId: original.targetId,
      eventMetadata: original.eventMetadata,
      payloadLevel: webhook.payloadLevel,
      includedDownloadUrls: webhook.includeDownloadUrls,
      status: 'pending',
      attempts: 0,
      httpStatus: null,
      latencyMs: null,
      errorCode: null,
      responseSnippet: null,
      nextRetryAt: null,
      completedAt: null,
      createdAt: now,
    });

    this.jobs.enqueue(deliverWebhookJob, {
      deliveryId: fresh.id,
      initiatedByAdminId: adminId,
      initiatedByKind: actor.kind === 'operator' ? 'operator' : 'admin',
    });

    return fresh.toDto();
  }

  /**
   * Assemble fresh-from-DB template props for the Owner auto-pause alert email job.
   * @param payload IDs-only job payload
   */
  public async autoPausedAlertNotice(
    payload: JobPayload<typeof sendWebhookAutoPausedAlertJob>,
  ): Promise<{ readonly to: string; readonly props: WebhookAutoPausedEmailProps } | null> {
    const organisation = await this.organisations.getById(this.unitOfWork.organisationId);
    const people = await this.admins.listPeopleByIds([payload.recipientId]);
    const recipient = people.get(payload.recipientId) ?? null;
    const webhook = await this.webhooks.getById(payload.webhookId);

    if (organisation === null || recipient === null) {
      return null;
    }

    const validatedUrl = webhook === null ? null : validateWebhookUrl(webhook.url);

    return {
      to: recipient.email,
      props: {
        organisation: organisation.displayName,
        webhookName: webhook?.name ?? 'Smazaný webhook',
        targetHost: validatedUrl?.ok === true ? validatedUrl.host : 'neznámý server',
        consecutiveFailures: String(payload.consecutiveFailures),
        pausedAt: czechDateTime(payload.pausedAt),
      },
    };
  }

  /**
   * Sign a prepared payload with Standard Webhooks HMAC-SHA256 and send it via WebhookSender.
   * @param outbound prepared payload, signing secrets, and decrypted custom headers
   */
  private async signAndSend(outbound: OutboundWebhookPayload): Promise<WebhookSendResult> {
    const timestampSeconds = Math.floor(this.clock.now().getTime() / 1000);
    const signatureHeader = signStandardWebhook({
      webhookId: outbound.eventId,
      timestampSeconds,
      rawBody: outbound.rawBody,
      secret: outbound.secret,
      previousSecret: outbound.previousSecret,
    });
    const headers = buildWebhookHeaders({
      eventType: outbound.eventType,
      webhookId: outbound.eventId,
      timestampSeconds,
      signatureHeader,
      customHeaders: outbound.customHeaders,
    });

    return this.sender.send({
      url: outbound.url,
      headers,
      body: outbound.rawBody,
    });
  }

  /**
   * Mark a pending or retrying delivery cancelled cleanly.
   * @param delivery delivery entity
   * @param now cancellation timestamp
   */
  private async markCancelled(delivery: WebhookDeliveryEntity, now: Date): Promise<void> {
    await this.deliveries.updateOutcome(delivery.id, {
      status: 'cancelled',
      attempts: delivery.attempts,
      httpStatus: delivery.httpStatus,
      latencyMs: delivery.latencyMs,
      errorCode: delivery.errorCode,
      responseSnippet: delivery.responseSnippet,
      nextRetryAt: null,
      completedAt: now,
    });
  }

  /**
   * Record a permanent metadata-only Audit entry for a Webhook delivery or test (never stores secrets or body).
   * @param actor acting admin, operator, or system
   * @param action webhook.deliver or webhook.test
   * @param target target entity
   * @param metadata safe outcome metadata
   */
  private async recordDeliveryAudit(
    actor: AuditActor,
    action: 'webhook.deliver' | 'webhook.test',
    target: { readonly type: 'registration' | 'participant' | 'webhook'; readonly id: string },
    metadata: {
      readonly webhookId: string;
      readonly webhookName: string;
      readonly eventId: string;
      readonly eventType: WebhookEventType;
      readonly httpStatus: number | null;
      readonly errorCode: WebhookDeliveryErrorCode | null;
      readonly attempt: number;
      readonly status: WebhookDeliveryStatus;
      readonly payloadLevel: WebhookPayloadLevel;
      readonly includedDownloadUrls: boolean;
    },
  ): Promise<void> {
    if (action === 'webhook.test') {
      await this.audit.record(actor, {
        action: 'webhook.test',
        target: { type: 'webhook', id: metadata.webhookId },
        change: { before: null, after: metadata },
      });

      return;
    }

    await this.audit.record(actor, {
      action: 'webhook.deliver',
      target,
      change: { before: null, after: metadata },
    });
  }

  /**
   * Decrypt the Webhook's signing secret, optional active previous secret, and optional custom headers.
   * @param webhook Webhook entity
   * @param now current instant
   */
  private async decryptCredentials(
    webhook: WebhookEntity,
    now: Date,
  ): Promise<{
    readonly secret: string;
    readonly previousSecret: string | null;
    readonly customHeaders: readonly WebhookCustomHeader[];
  }> {
    const cipher = await this.encryption.cipher();
    const secret = cipher.decrypt(webhook.secretEncrypted);
    const previousSecret =
      webhook.previousSecretEncrypted !== null &&
      webhook.previousSecretExpiresAt !== null &&
      webhook.previousSecretExpiresAt > now
        ? cipher.decrypt(webhook.previousSecretEncrypted)
        : null;
    const customHeaders =
      webhook.customHeadersEncrypted === null
        ? []
        : storedCustomHeadersSchema.parse(JSON.parse(cipher.decrypt(webhook.customHeadersEncrypted)) as unknown);

    return { secret, previousSecret, customHeaders };
  }

  /**
   * Increment consecutiveFailures and auto-pause the Webhook with an Audit entry and Owner emails when
   * failures reach 20 in a row or the unbroken failure streak spans at least 72 hours with zero successes.
   * Caller must hold the row lock (`getByIdForUpdate`) on `webhook`.
   * @param webhook locked Webhook entity
   * @param now current instant
   */
  private async recordFailureAndMaybeAutoPause(webhook: WebhookEntity, now: Date): Promise<void> {
    const nextFailures = webhook.consecutiveFailures + 1;
    const longFailureStreak = await this.deliveries.hasFailureStreakSince(
      webhook.id,
      webhook.consecutiveFailures,
      new Date(now.getTime() - AUTO_PAUSE_WINDOW_MS),
    );
    const shouldAutoPause = webhook.enabled && (nextFailures >= AUTO_PAUSE_CONSECUTIVE_FAILURES || longFailureStreak);

    if (!shouldAutoPause) {
      await this.webhooks.update(webhook.id, { consecutiveFailures: nextFailures, updatedAt: now });

      return;
    }

    const paused = await this.webhooks.update(webhook.id, {
      consecutiveFailures: nextFailures,
      enabled: false,
      autoPausedAt: now,
      updatedAt: now,
    });

    await this.audit.record(
      { kind: 'system' },
      {
        action: 'webhook.auto_pause',
        target: { type: 'webhook', id: paused.id },
        change: { before: webhook.toAuditRow(), after: paused.toAuditRow() },
      },
    );

    const ownerIds = await this.memberships.listOwnerIds();
    const pausedAt = now.toISOString();

    for (const recipientId of ownerIds) {
      this.jobs.enqueue(sendWebhookAutoPausedAlertJob, {
        recipientId,
        webhookId: paused.id,
        consecutiveFailures: nextFailures,
        pausedAt,
      });
    }
  }
}
