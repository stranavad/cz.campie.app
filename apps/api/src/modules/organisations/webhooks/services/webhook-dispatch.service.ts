import { Injectable } from '@nestjs/common';

import type { WebhookActorKind, WebhookActorSource, WebhookOperationalEventType } from '@repo/schema/webhooks';

import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { JobQueue } from '../../../../core/jobs/job-queue.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import type { WebhookDeliveryEventMetadata } from '../../../../db/organisations/webhook-deliveries.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { WebhookDeliveryRepository } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.repository.ts';
import { WebhookRepository } from '../../../../repositories/organisations/webhook/webhook.repository.ts';
import { deliverWebhookJob } from '../webhook.jobs.ts';
import { generateUuidV7 } from './webhook-delivery.service.ts';

export type WebhookTargetType =
  | 'registration'
  | 'participant'
  | 'payment'
  | 'invoice_request'
  | 'consent_signature'
  | 'document_upload'
  | 'health_record'
  | 'camp_letter';

export interface DispatchWebhookInput {
  readonly eventType: WebhookOperationalEventType;
  readonly campId: string;
  readonly registrationId: string;
  readonly targetType: WebhookTargetType;
  readonly targetId: string;
  readonly actor: {
    readonly kind: WebhookActorKind;
    readonly source?: WebhookActorSource;
  };
  readonly metadata?: WebhookDeliveryEventMetadata;
}

// Transactional Webhook dispatcher called directly inside domain services' existing UnitOfWork transactions.
// Writes metadata-only `webhook_deliveries` rows and enqueues IDs-only BullMQ jobs via `UnitOfWork.gatherAfterCommit`
// (inside `JobQueue.enqueue`), so rolled-back transactions never trigger outbound HTTP calls.
@Injectable()
export class WebhookDispatchService {
  constructor(
    private readonly organisations: OrganisationRepository,
    private readonly webhooks: WebhookRepository,
    private readonly deliveries: WebhookDeliveryRepository,
    private readonly jobs: JobQueue,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * Dispatch a Campie operational domain event to every enabled Webhook of the current Organisation matching
   * both `eventType` and `campId` (when the Organisation is `approved`).
   * @param input event identity, target entity, actor metadata, and optional non-PII context IDs
   */
  public async dispatch(input: DispatchWebhookInput): Promise<void> {
    const organisation = await this.organisations.getById(this.unitOfWork.organisationId);

    if (organisation === null || organisation.status !== 'approved') {
      return;
    }

    const matched = await this.webhooks.listEnabledForEvent(input.eventType, input.campId);

    if (matched.length === 0) {
      return;
    }

    const now = this.clock.now();
    const eventId = generateUuidV7(now);

    for (const webhook of matched) {
      const delivery = await this.deliveries.create({
        webhookId: webhook.id,
        eventId,
        eventType: input.eventType,
        actorKind: input.actor.kind,
        actorSource: input.actor.source ?? null,
        campId: input.campId,
        registrationId: input.registrationId,
        targetType: input.targetType,
        targetId: input.targetId,
        eventMetadata: input.metadata ?? null,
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

      this.jobs.enqueue(deliverWebhookJob, { deliveryId: delivery.id });
    }
  }

  /**
   * Cancel every pending or retrying Webhook delivery belonging to a Registration (including its Participants,
   * Payments, Invoice requests, Consents, Documents, Health records, and Camp letters). Called by
   * `ErasureService` before erasing personal data and dispatching `registration.erased`.
   * @param registrationId Registration id being Erased
   */
  public cancelPendingForRegistration(registrationId: string): Promise<number> {
    return this.deliveries.cancelPendingByRegistration(registrationId, this.clock.now());
  }
}
