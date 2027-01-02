import { Injectable } from '@nestjs/common';

import {
  resolveExternalV1RegistrationForm,
  type ExternalV1Camp,
  type ExternalV1CampSummary,
  type ExternalV1CardPaymentResult,
  type ExternalV1PreviewPriceBody,
  type ExternalV1PreviewPriceResponse,
  type ExternalV1RegistrationForm,
  type ExternalV1StartCardPaymentBody,
  type ExternalV1StartedCardPayment,
  type ExternalV1SubmitRegistrationBody,
  type ExternalV1SubmittedPrihlaskyBody,
  type ExternalV1SubmittedPrihlaskyResponse,
  type ExternalV1SubmittedRegistration,
  type ExternalV1Turnus,
} from '@repo/schema/external-v1';

import type { ApiKeyScope } from '../../../core/access/request-scope.ts';
import type { FileDownload } from '../../../core/files/file.service.ts';
import { CampService } from '../../camps/camp/services/camp.service.ts';
import { PrivacyNoticeService } from '../../camps/privacy-notice/services/privacy-notice.service.ts';
import { PricePreviewService } from '../../camps/registration-form/services/price-preview.service.ts';
import { RegistrationFormService } from '../../camps/registration-form/services/registration-form.service.ts';
import { CardPaymentService } from '../../registrations/card-payment/services/card-payment.service.ts';
import { RegistrationService } from '../../registrations/registration/services/registration.service.ts';

@Injectable()
export class ExternalV1Service {
  constructor(
    private readonly camps: CampService,
    private readonly forms: RegistrationFormService,
    private readonly privacyNotices: PrivacyNoticeService,
    private readonly prices: PricePreviewService,
    private readonly registrations: RegistrationService,
    private readonly cardPayments: CardPaymentService,
  ) {}

  /**
   * List the Organisation's Camps in the decoupled v1 summary shape.
   */
  public listCamps(): Promise<ExternalV1CampSummary[]> {
    return this.camps.listExternal();
  }

  /**
   * Get one Camp by its current or former slug in the decoupled v1 shape.
   * @param campSlug Camp slug or former slug
   */
  public async getCamp(campSlug: string): Promise<ExternalV1Camp> {
    const camp = await this.camps.getPublic(campSlug);

    return {
      id: camp.id,
      name: camp.name,
      slug: camp.slug,
      websiteUrl: camp.websiteUrl,
      description: camp.description,
      contactName: camp.contactName,
      contactEmail: camp.contactEmail,
      contactPhone: camp.contactPhone,
      accentColour: camp.accentColour,
      cardPayments: camp.cardPayments,
      invoiceRequests: camp.invoiceRequests,
      siblingDiscount: camp.siblingDiscount,
    };
  }

  /**
   * List Turnusy of a Camp (by current or former slug) in the decoupled v1 shape.
   * @param campSlug Camp slug or former slug
   */
  public async listTurnusy(campSlug: string): Promise<ExternalV1Turnus[]> {
    const turnusy = await this.camps.listPublicTurnusy(campSlug);

    return turnusy.map((turnus) => ({
      id: turnus.id,
      name: turnus.name,
      startDate: turnus.startDate,
      endDate: turnus.endDate,
      place: turnus.place,
      minAge: turnus.minAge,
      maxAge: turnus.maxAge,
      websiteUrl: turnus.websiteUrl,
      basePrice: turnus.basePrice,
      earlyBirdPrice: turnus.earlyBirdPrice,
      earlyBirdLastDay: turnus.earlyBirdLastDay,
      priceNow: turnus.priceNow,
      deposit: turnus.deposit,
      opensAt: turnus.opensAt,
      closesAt: turnus.closesAt,
      availability: turnus.availability,
      remainingPlaces: turnus.remainingPlaces,
    }));
  }

  /**
   * Get the resolved, self-describing v1 registration form schema for a Camp's latest published version.
   * @param campSlug Camp slug or former slug
   */
  public async getRegistrationForm(campSlug: string): Promise<ExternalV1RegistrationForm> {
    const latest = await this.forms.getLatestPublishedBySlug(campSlug);

    return resolveExternalV1RegistrationForm({
      version: latest.version,
      publishedAt: latest.publishedAt.toISOString(),
      maxParticipants: latest.maxParticipants,
      definition: latest.definition,
      declarations: latest.declarations,
      privacyNoticeUrl: await this.privacyNotices.urlOf(latest.campId),
    });
  }

  /**
   * Open the decrypted PDF stream of a declaration belonging to a Camp's latest published form.
   * @param campSlug Camp slug or former slug
   * @param declarationId declaration id
   */
  public openDeclarationFile(campSlug: string, declarationId: string): Promise<FileDownload> {
    return this.forms.openDeclarationFile(campSlug, declarationId);
  }

  /**
   * Preview live registration pricing and discount code status for an external API v1 caller.
   * @param campSlug Camp slug or former slug
   * @param body price preview payload
   * @param apiKey authenticated API key context
   */
  public async previewPrice(
    campSlug: string,
    body: ExternalV1PreviewPriceBody,
    apiKey: ApiKeyScope,
  ): Promise<ExternalV1PreviewPriceResponse> {
    const result = await this.prices.previewExternal(campSlug, body, apiKey);

    return {
      lines: result.lines.map((line) => ({
        kind: line.kind,
        participant: line.participant,
        label: line.label,
        amount: line.amount,
      })),
      total: result.total,
      depositAvailable: result.depositAvailable,
      depositTotal: result.depositTotal,
      discountCode: result.discountCode,
    };
  }

  /**
   * Submit a Registration via the external API v1 with source `api`, forwarded client IP, and API key audit metadata.
   * @param campSlug Camp slug or former slug
   * @param body registration submission payload
   * @param apiKey authenticated API key context
   */
  public async submitRegistration(
    campSlug: string,
    body: ExternalV1SubmitRegistrationBody,
    apiKey: ApiKeyScope,
  ): Promise<ExternalV1SubmittedRegistration> {
    const result = await this.registrations.submitExternal(campSlug, body, apiKey);

    return {
      id: result.id,
      variableSymbol: result.variableSymbol,
      total: result.total,
      depositTotal: result.depositTotal,
      payment: result.payment,
    };
  }

  /**
   * Look up submitted Přihlášky by idempotency key, returning absolute signed download URLs on the API host.
   * @param campSlug Camp slug or former slug
   * @param body lookup body with idempotencyKey
   * @param apiKey authenticated API key context
   */
  public async getSubmittedPrihlasky(
    campSlug: string,
    body: ExternalV1SubmittedPrihlaskyBody,
    apiKey: ApiKeyScope,
  ): Promise<ExternalV1SubmittedPrihlaskyResponse> {
    const result = await this.registrations.submittedPrihlaskyExternal(campSlug, body, apiKey);

    return {
      participants: result.participants.map((participant) => ({
        position: participant.position,
        prihlaska: participant.prihlaska,
      })),
    };
  }

  /**
   * Start a Comgate card payment for a submitted Registration with optional allowlisted `returnUrl`.
   * @param body idempotencyKey and optional returnUrl
   * @param apiKey authenticated API key context
   */
  public startCardPayment(
    body: ExternalV1StartCardPaymentBody,
    apiKey: ApiKeyScope,
  ): Promise<ExternalV1StartedCardPayment> {
    return this.cardPayments.startExternal(body.idempotencyKey, body.returnUrl, apiKey);
  }

  /**
   * Read the status and fallback bank/QR payment details of a Comgate card payment transaction.
   * @param transactionId Comgate transaction id
   * @param apiKey authenticated API key context
   */
  public getCardPaymentResult(transactionId: string, apiKey: ApiKeyScope): Promise<ExternalV1CardPaymentResult> {
    return this.cardPayments.resultExternal(transactionId, apiKey);
  }
}
