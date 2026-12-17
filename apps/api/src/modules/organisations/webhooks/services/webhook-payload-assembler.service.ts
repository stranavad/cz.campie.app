import { Injectable } from '@nestjs/common';

import {
  buildWebhookSamplePayload,
  getWebhookEnvelopeSchema,
  WEBHOOK_API_VERSION,
  type WebhookEnvelope,
  type WebhookEventType,
  type WebhookOperationalEventType,
} from '@repo/schema/webhooks';

import type { OrganisationEntity } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import type { WebhookDeliveryEntity } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.entity.ts';
import type { WebhookEntity } from '../../../../repositories/organisations/webhook/webhook.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { ConsentDocumentWebhookAssemblers } from '../assemblers/consent-document-webhook.assemblers.ts';
import { HealthLetterWebhookAssemblers } from '../assemblers/health-letter-webhook.assemblers.ts';
import { PaymentWebhookAssemblers } from '../assemblers/payment-webhook.assemblers.ts';
import { RegistrationWebhookAssemblers } from '../assemblers/registration-webhook.assemblers.ts';

export type AssembledWebhookPayload =
  | { readonly status: 'ready'; readonly envelope: WebhookEnvelope; readonly rawBody: string }
  | { readonly status: 'erased' };

type OperationalWebhookAssembler = (
  delivery: WebhookDeliveryEntity,
  organisation: OrganisationEntity,
) => Promise<AssembledWebhookPayload>;

@Injectable()
export class WebhookPayloadAssemblerService {
  private readonly assemblers: Readonly<Record<WebhookOperationalEventType, OperationalWebhookAssembler>>;

  constructor(
    private readonly registrations: RegistrationRepository,
    registrationAssemblers: RegistrationWebhookAssemblers,
    paymentAssemblers: PaymentWebhookAssemblers,
    consentDocumentAssemblers: ConsentDocumentWebhookAssemblers,
    healthLetterAssemblers: HealthLetterWebhookAssemblers,
  ) {
    this.assemblers = {
      'registration.created': (delivery, organisation) =>
        registrationAssemblers.registrationCreated(delivery, organisation),
      'registration.moved': (delivery, organisation) =>
        registrationAssemblers.registrationMoved(delivery, organisation),
      'participant.cancelled': (delivery, organisation) =>
        registrationAssemblers.participantCancelled(delivery, organisation),
      'registration.erased': (delivery, organisation) =>
        registrationAssemblers.registrationErased(delivery, organisation),
      'payment.recorded': (delivery, organisation) => paymentAssemblers.paymentRecorded(delivery, organisation),
      'invoice_request.created': (delivery, organisation) =>
        paymentAssemblers.invoiceRequestChanged('invoice_request.created', delivery, organisation),
      'invoice_request.updated': (delivery, organisation) =>
        paymentAssemblers.invoiceRequestChanged('invoice_request.updated', delivery, organisation),
      'invoice_request.invoiced': (delivery, organisation) =>
        paymentAssemblers.invoiceRequestInvoiced(delivery, organisation),
      'consent.signed': (delivery, organisation) => consentDocumentAssemblers.consentSigned(delivery, organisation),
      'consent.withdrawn': (delivery, organisation) =>
        consentDocumentAssemblers.consentWithdrawn(delivery, organisation),
      'document.uploaded': (delivery, organisation) =>
        consentDocumentAssemblers.documentUploaded(delivery, organisation),
      'document.reviewed': (delivery, organisation) =>
        consentDocumentAssemblers.documentReviewed(delivery, organisation),
      'health_record.completed': (delivery, organisation) =>
        healthLetterAssemblers.healthRecordCompleted(delivery, organisation),
      'health_record.reopened': (delivery, organisation) =>
        healthLetterAssemblers.healthRecordReopened(delivery, organisation),
      'camp_letter.submitted': (delivery, organisation) =>
        healthLetterAssemblers.campLetterSubmitted(delivery, organisation),
    };
  }

  /**
   * Tell whether the target Registration of a delivery has been Erased (only `registration.erased` may still fire).
   * @param delivery delivery metadata row
   */
  public async isTargetErased(
    delivery: Pick<WebhookDeliveryEntity, 'eventType' | 'registrationId' | 'targetType' | 'targetId'>,
  ): Promise<boolean> {
    if (delivery.eventType === 'registration.erased' || delivery.eventType === 'webhook.test') {
      return false;
    }

    if (delivery.registrationId !== null) {
      const registration = await this.registrations.getById(delivery.registrationId);

      return registration === null || registration.erasedAt !== null;
    }

    if (delivery.targetType === 'registration') {
      const registration = await this.registrations.getById(delivery.targetId);

      return registration === null || registration.erasedAt !== null;
    }

    if (delivery.targetType === 'participant') {
      const participant = await this.registrations.getParticipant(delivery.targetId);

      if (participant === null) {
        return true;
      }

      const registration = await this.registrations.getById(participant.registrationId);

      return registration === null || registration.erasedAt !== null;
    }

    return false;
  }

  /**
   * Assemble and strictly Zod-validate the outbound v1 payload for a queued delivery.
   * Runs inside Phase 1's short unit of work so the DB transaction closes before any network I/O.
   * @param delivery delivery metadata row
   * @param webhook parent Webhook configuration
   * @param organisation parent Organisation
   */
  public async assemble(
    delivery: WebhookDeliveryEntity,
    webhook: WebhookEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    if (await this.isTargetErased(delivery)) {
      return { status: 'erased' };
    }

    if (delivery.eventType === 'webhook.test' || delivery.targetType === 'webhook') {
      const envelope = this.assembleTestEnvelope(
        webhook,
        organisation,
        delivery.eventType,
        delivery.eventId,
        delivery.createdAt,
      );

      return { status: 'ready', envelope, rawBody: JSON.stringify(envelope) };
    }

    return this.assemblers[delivery.eventType](delivery, organisation);
  }

  /**
   * Assemble a clearly fake, Zod-validated sample payload for an interactive Test webhook call.
   * Never reads real Participant/Guardian PII or real stored files.
   * @param webhook target Webhook
   * @param organisation current Organisation
   * @param eventType event type to simulate (defaults to 'webhook.test')
   * @param eventId fresh UUIDv7 event id
   * @param occurredAt current instant
   */
  public assembleTestEnvelope(
    webhook: WebhookEntity,
    organisation: OrganisationEntity,
    eventType: WebhookEventType,
    eventId: string,
    occurredAt: Date,
  ): WebhookEnvelope {
    const sample = buildWebhookSamplePayload(eventType, webhook.payloadLevel, webhook.includeDownloadUrls);
    const schema = getWebhookEnvelopeSchema(eventType, webhook.payloadLevel);
    const data =
      eventType === 'webhook.test'
        ? {
            webhookId: webhook.id,
            webhookName: webhook.name,
            message: 'Testovací doručení webhooku',
            sentAt: occurredAt.toISOString(),
          }
        : sample.data;

    return schema.parse({
      ...sample,
      apiVersion: WEBHOOK_API_VERSION,
      eventId,
      occurredAt: occurredAt.toISOString(),
      organisation: {
        id: organisation.id,
        name: organisation.displayName,
        subdomain: organisation.subdomain,
      },
      data,
    });
  }
}
