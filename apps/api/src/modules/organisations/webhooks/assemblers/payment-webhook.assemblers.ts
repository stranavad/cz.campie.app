import { Injectable } from '@nestjs/common';

import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import type { OrganisationEntity } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import type { WebhookDeliveryEntity } from '../../../../repositories/organisations/webhook-delivery/webhook-delivery.entity.ts';
import type { InvoiceRequestEntity } from '../../../../repositories/registrations/invoice-request/invoice-request.entity.ts';
import { InvoiceRequestRepository } from '../../../../repositories/registrations/invoice-request/invoice-request.repository.ts';
import { PaymentRepository } from '../../../../repositories/registrations/payment/payment.repository.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import type { AssembledWebhookPayload } from '../services/webhook-payload-assembler.service.ts';
import { WebhookAssemblerContext } from './webhook-assembler.context.ts';

function formatCompanyAddress(invoiceRequest: InvoiceRequestEntity): string {
  const cityLine = [invoiceRequest.postcode, invoiceRequest.city].filter(Boolean).join(' ').trim();

  return [invoiceRequest.street, cityLine].filter(Boolean).join(', ');
}

@Injectable()
export class PaymentWebhookAssemblers {
  constructor(
    private readonly registrations: RegistrationRepository,
    private readonly payments: PaymentRepository,
    private readonly invoiceRequests: InvoiceRequestRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly context: WebhookAssemblerContext,
  ) {}

  /**
   * Assemble fresh-from-DB `payment.recorded` payload across minimal, standard, and full.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async paymentRecorded(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const payment = await this.payments.getById(delivery.targetId);

    if (payment === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(payment.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    const minimal = {
      paymentId: payment.id,
      registrationId: registration.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      amount: payment.amount,
      isCorrecting: payment.source === 'correction',
      payer: payment.payer,
      source: payment.source === 'gateway' ? ('comgate' as const) : ('manual' as const),
      paidAt: payment.recordedAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const { balance, paymentStatus } = await this.context.balanceOfRegistration(registration);
    const guardians = await this.registrations.listGuardians(registration.id);

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      note: payment.note === '' ? null : payment.note,
      paymentStatus,
      totalAmount: balance.total,
      paidTotal: balance.paid,
      amountDueNow: balance.amountDue.amount,
      guardians: this.context.formatGuardians(guardians),
    });
  }

  /**
   * Assemble fresh-from-DB `invoice_request.created` or `invoice_request.updated` payload.
   * @param eventType created or updated
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async invoiceRequestChanged(
    eventType: 'invoice_request.created' | 'invoice_request.updated',
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const invoiceRequest = await this.invoiceRequests.getById(delivery.targetId);

    if (invoiceRequest === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(invoiceRequest.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    const status = invoiceRequest.invoicedOn === null ? ('requested' as const) : ('invoiced' as const);
    const timestampField =
      eventType === 'invoice_request.created'
        ? { createdAt: delivery.createdAt.toISOString() }
        : { updatedAt: delivery.createdAt.toISOString() };
    const minimal = {
      invoiceRequestId: invoiceRequest.id,
      registrationId: registration.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      amount: invoiceRequest.amount,
      status,
      ...timestampField,
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const guardians = await this.registrations.listGuardians(registration.id);

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      companyName: invoiceRequest.companyName,
      companyIco: invoiceRequest.ico === '' ? null : invoiceRequest.ico,
      companyDic: invoiceRequest.dic,
      companyAddress: formatCompanyAddress(invoiceRequest),
      contactEmail: invoiceRequest.email,
      note: invoiceRequest.note,
      guardians: this.context.formatGuardians(guardians),
    });
  }

  /**
   * Assemble fresh-from-DB `invoice_request.invoiced` payload, attaching non-health Invoice PDFs.
   * @param delivery delivery metadata row
   * @param organisation current Organisation
   */
  public async invoiceRequestInvoiced(
    delivery: WebhookDeliveryEntity,
    organisation: OrganisationEntity,
  ): Promise<AssembledWebhookPayload> {
    const invoiceRequest = await this.invoiceRequests.getById(delivery.targetId);

    if (invoiceRequest === null) {
      return { status: 'erased' };
    }

    const registration = await this.registrations.getById(invoiceRequest.registrationId);

    if (registration === null || registration.erasedAt !== null) {
      return { status: 'erased' };
    }

    const turnus = await this.turnusy.getById(registration.turnusId);
    const camp = turnus === null ? null : await this.camps.getById(turnus.campId);

    if (turnus === null || camp === null) {
      return { status: 'erased' };
    }

    const fileRows = await this.invoiceRequests.listFiles(invoiceRequest.id);
    const minimal = {
      invoiceRequestId: invoiceRequest.id,
      registrationId: registration.id,
      campId: camp.id,
      campName: camp.name,
      turnusId: turnus.id,
      turnusName: turnus.name,
      amount: invoiceRequest.amount,
      status: 'invoiced' as const,
      invoiceFileCount: fileRows.length,
      invoicedAt: delivery.createdAt.toISOString(),
      adminUrl: this.context.adminUrl(`/prihlasky/${registration.id}`),
    };

    if (delivery.payloadLevel === 'minimal') {
      return this.context.finish(delivery, organisation, camp, minimal);
    }

    const resolvedFiles = await this.context.resolveFiles(
      fileRows.map(({ fileId }) => fileId),
      {
        payloadLevel: delivery.payloadLevel,
        includeDownloadUrls: delivery.includedDownloadUrls,
        sensitive: false,
      },
    );
    const invoiceFiles = fileRows.flatMap(({ fileId }) => {
      const file = resolvedFiles.get(fileId);

      return file === undefined ? [] : [file];
    });

    return this.context.finish(delivery, organisation, camp, {
      ...minimal,
      variableSymbol: registration.variableSymbol,
      companyName: invoiceRequest.companyName,
      companyIco: invoiceRequest.ico === '' ? null : invoiceRequest.ico,
      companyDic: invoiceRequest.dic,
      companyAddress: formatCompanyAddress(invoiceRequest),
      contactEmail: invoiceRequest.email,
      invoiceFiles,
    });
  }
}
