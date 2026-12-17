import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

import type {
  ExternalV1CardPaymentErrorCode,
  ExternalV1CardPaymentResult,
  ExternalV1StartedCardPayment,
} from '@repo/schema/external-v1';
import type { StartPortalCardPaymentBody } from '@repo/schema/portal';
import type { CardPaymentErrorCode, CardPaymentRedirect, CardPaymentResult } from '@repo/schema/registrations';

import type { ApiKeyScope } from '../../../../core/access/request-scope.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import { PaymentGateway } from '../../../../core/ports/payment-gateway/payment-gateway.port.ts';
import { RateLimiter, type RateLimit, type RequestLimit } from '../../../../core/rate-limits/rate-limiter.ts';
import { CampRepository } from '../../../../repositories/camps/camp/camp.repository.ts';
import { TurnusRepository } from '../../../../repositories/camps/turnus/turnus.repository.ts';
import { publicLogoUrl } from '../../../../repositories/organisations/organisation/organisation.entity.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { CardPaymentRepository } from '../../../../repositories/registrations/card-payment/card-payment.repository.ts';
import { PaymentRepository } from '../../../../repositories/registrations/payment/payment.repository.ts';
import type { RegistrationEntity } from '../../../../repositories/registrations/registration/registration.entity.ts';
import { RegistrationRepository } from '../../../../repositories/registrations/registration/registration.repository.ts';
import { effectiveBranding } from '../../../camps/camp-branding/services/camp-branding.service.ts';
import { PaymentGatewayService } from '../../../organisations/payment-gateway/services/payment-gateway.service.ts';
import { LedgerService } from '../../ledger/services/ledger.service.ts';
import { openedBySubmittedKey } from '../../registration/submitted-key.ts';

const registrationIdSchema = z.uuid();

/**
 * Refuse a card payment with a code the frontend translates.
 * @param code why
 */
function refused(code: CardPaymentErrorCode): ConflictException {
  return new ConflictException({ code, message: 'No card payment can be started' });
}

// Card payments through the Organisation's own Comgate account: starting one for a Registration, showing
// how one ended, and recording one Comgate reports paid. Logs ids only.
@Injectable()
export class CardPaymentService {
  private readonly logger = new Logger(CardPaymentService.name);
  private readonly notificationLimit: RequestLimit;
  private readonly paymentLimit: RequestLimit;
  private readonly resultLimit: RequestLimit;
  private readonly apiKeyPaymentLimit: RateLimit;
  private readonly apiKeyResultLimit: RateLimit;
  private readonly scheme: string;
  private readonly domain: string;

  constructor(
    private readonly gatewayAccounts: PaymentGatewayService,
    private readonly gateway: PaymentGateway,
    private readonly registrations: RegistrationRepository,
    private readonly cardPayments: CardPaymentRepository,
    private readonly payments: PaymentRepository,
    private readonly turnusy: TurnusRepository,
    private readonly camps: CampRepository,
    private readonly organisations: OrganisationRepository,
    private readonly ledger: LedgerService,
    private readonly unitOfWork: UnitOfWork,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    const limits = config.get('requestLimits', { infer: true });

    this.notificationLimit = limits.gatewayNotification;
    this.paymentLimit = limits.cardPayment;
    this.resultLimit = limits.cardPaymentResult;
    this.apiKeyPaymentLimit = limits.apiKeyCardPayment;
    this.apiKeyResultLimit = limits.apiKeyCardPaymentResult;
    this.scheme = config.get('PLATFORM_SCHEME', { infer: true });
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
  }

  /**
   * Start a card payment of the amount due now, straight after a submission, found by its key.
   * @param idempotencyKey the submission's key
   * @param ipAddress where the request came from
   * @throws {NotFoundException} when no Registration not Erased was submitted with the key in the last day
   */
  public async startAfterSubmission(idempotencyKey: string, ipAddress: string): Promise<CardPaymentRedirect> {
    await this.rateLimiter.admit(this.paymentLimit, { ipAddress, target: this.unitOfWork.organisationId });
    const registration = await this.registrations.getByIdempotencyKey(idempotencyKey);

    if (!openedBySubmittedKey(registration, this.clock.now())) {
      throw new NotFoundException();
    }

    const { redirectUrl } = await this.startPayment(
      registration,
      (await this.ledger.balanceOf(registration.id)).amountDue.amount,
    );

    return { redirectUrl };
  }

  /**
   * Start a card payment for an external API v1 caller, validating optional `returnUrl` against the
   * calling API key's `allowedReturnOrigins` and returning both `redirectUrl` and `transactionId`.
   * @param idempotencyKey the submission's idempotency key
   * @param returnUrl optional return URL on an allowlisted origin
   * @param apiKey authenticated API key context
   * @throws {BadRequestException} return_url_not_allowed when returnUrl is invalid or not in allowedReturnOrigins
   * @throws {NotFoundException} when no matching Registration was submitted in the last day
   */
  public async startExternal(
    idempotencyKey: string,
    returnUrl: string | undefined,
    apiKey: ApiKeyScope,
  ): Promise<ExternalV1StartedCardPayment> {
    await this.rateLimiter.admitWithApiKey(this.paymentLimit, this.apiKeyPaymentLimit, {
      ipAddress: apiKey.clientIp,
      target: this.unitOfWork.organisationId,
      apiKeyId: apiKey.id,
    });

    const resolvedReturnUrl =
      returnUrl === undefined ? undefined : buildExternalReturnUrl(returnUrl, apiKey.allowedReturnOrigins);
    const registration = await this.registrations.getByIdempotencyKey(idempotencyKey);

    if (!openedBySubmittedKey(registration, this.clock.now())) {
      throw new NotFoundException();
    }

    return this.startPayment(
      registration,
      (await this.ledger.balanceOf(registration.id)).amountDue.amount,
      resolvedReturnUrl,
    );
  }

  /**
   * Start a card payment of one of the guardian's Registrations: the amount due now, or all outstanding of
   * the guardian's share.
   * @param email the signed-in guardian's email
   * @param registrationId Registration id
   * @param body which amount
   * @param ipAddress where the request came from
   * @throws {NotFoundException} when the guardian has no access to the Registration
   */
  public async startForGuardian(
    email: string,
    registrationId: string,
    body: StartPortalCardPaymentBody,
    ipAddress: string,
  ): Promise<CardPaymentRedirect> {
    await this.rateLimiter.admit(this.paymentLimit, { ipAddress, target: this.unitOfWork.organisationId });
    const registration = await this.registrations.getByGuardian(email, registrationId);

    if (registration === null) {
      throw new NotFoundException();
    }

    const balance = await this.ledger.balanceOf(registration.id);

    const { redirectUrl } = await this.startPayment(
      registration,
      body.amount === 'due_now' ? balance.amountDue.amount : balance.guardian.balance,
    );

    return { redirectUrl };
  }

  /**
   * Show how a card payment ended, with the Camp's branding and website: its amount, the Registration's
   * Variable symbol and children by first name, and how to pay by transfer while it has not gone through,
   * all from the payment the transaction id names, never from what the caller sends. Comgate may send the guardian
   * back before it notifies, or its notification may be lost, so a transaction it reports paid is recorded
   * here as a notification would.
   * @param transactionId Comgate's transaction id
   * @param ipAddress where the request came from
   * @throws {NotFoundException} when no card payment of the Organisation has the transaction id, or its
   * Registration was Erased
   */
  public async result(transactionId: string, ipAddress: string): Promise<CardPaymentResult> {
    await this.rateLimiter.admit(this.resultLimit, { ipAddress, target: this.unitOfWork.organisationId });
    const payment = await this.cardPayments.getByTransactionId(transactionId);

    if (payment === null) {
      throw new NotFoundException();
    }

    const registration = await this.registrations.getByIdOrThrow(payment.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const turnus = await this.turnusy.getByIdOrThrow(registration.turnusId);
    const camp = await this.camps.getByIdOrThrow(turnus.campId);
    const { accentColour, logoFileId } = effectiveBranding(
      camp,
      await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId),
    );

    const state = await this.stateOf(registration.id, transactionId);
    const participants = await this.registrations.listParticipants(registration.id);

    return {
      state,
      amount: payment.amount,
      registrationId: registration.id,
      variableSymbol: registration.variableSymbol,
      firstNames: participants.map(({ firstName }) => firstName),
      payment: state === 'paid' ? null : await this.ledger.paymentInstructionsOf(registration.id),
      campName: camp.name,
      accentColour,
      logoUrl: logoFileId === null ? null : publicLogoUrl(logoFileId),
      websiteUrl: turnus.websiteUrl ?? camp.websiteUrl,
    };
  }

  /**
   * Fetch a card payment result for an external API v1 caller, checking Comgate when still pending and
   * recording paid transactions identically to `result`.
   * @param transactionId Comgate transaction id
   * @param apiKey authenticated API key context
   * @throws {NotFoundException} when no matching card payment exists in the Organisation or Registration was Erased
   */
  public async resultExternal(transactionId: string, apiKey: ApiKeyScope): Promise<ExternalV1CardPaymentResult> {
    await this.rateLimiter.admitWithApiKey(this.resultLimit, this.apiKeyResultLimit, {
      ipAddress: apiKey.clientIp,
      target: this.unitOfWork.organisationId,
      apiKeyId: apiKey.id,
    });

    const payment = await this.cardPayments.getByTransactionId(transactionId);

    if (payment === null) {
      throw new NotFoundException();
    }

    const registration = await this.registrations.getByIdOrThrow(payment.registrationId);

    if (registration.erasedAt !== null) {
      throw new NotFoundException();
    }

    const state = await this.stateOf(registration.id, transactionId);
    const participants = await this.registrations.listParticipants(registration.id);

    return {
      state,
      amount: payment.amount,
      registrationId: registration.id,
      variableSymbol: registration.variableSymbol,
      firstNames: participants.map(({ firstName }) => firstName),
      payment: state === 'paid' ? null : await this.ledger.paymentInstructionsOf(registration.id),
    };
  }

  /**
   * Handle Comgate's notification of a transaction: fetch its status with the current Organisation's keys,
   * never trusting the notification, and record it once paid. A transaction the account does not know, one
   * not paid, or one of a Registration this Organisation has not is ignored. Anyone may post one, and each
   * costs a call to Comgate, so they are limited per address and Organisation.
   * @param transactionId Comgate's transaction id
   * @param ipAddress where the notification came from
   */
  public async handleNotification(transactionId: string, ipAddress: string): Promise<void> {
    // A transaction this Organisation never started is answered at once, without asking Comgate or counting
    // against the Organisation, so made-up notifications cannot use up the limit real ones need.
    if ((await this.cardPayments.getByTransactionId(transactionId)) === null) {
      await this.rateLimiter.admitAddress(this.notificationLimit, ipAddress);

      return;
    }

    await this.rateLimiter.admit(this.notificationLimit, { ipAddress, target: this.unitOfWork.organisationId });
    const credentials = await this.gatewayAccounts.credentials();

    if (credentials === null) {
      this.logger.warn(
        `Notification of ${transactionId} to Organisation ${this.unitOfWork.organisationId} without Comgate keys`,
      );

      return;
    }

    const payment = await this.gateway.getPayment(credentials, transactionId);

    if (payment === null || payment.status !== 'paid' || payment.amountCzk <= 0) {
      return;
    }

    const registrationId = registrationIdSchema.safeParse(payment.referenceId);
    const recorded = registrationId.success
      ? await this.ledger.recordGatewayPayment({
          registrationId: registrationId.data,
          transactionId: payment.transactionId,
          amount: payment.amountCzk,
        })
      : null;

    if (recorded !== null) {
      this.logger.log(`Recorded card payment ${payment.transactionId} as ${recorded.id}`);
    }
  }

  /**
   * Create a payment at Comgate with the current Organisation's account and remember it. Comgate failing
   * refuses only the card payment; bank transfer stays.
   * @param registration the Registration
   * @param amount what to pay
   * @param customReturnUrl optional allowlisted return URL for external API callers
   * @throws {ConflictException} card_payment_nothing_due when nothing is to be paid; card_payment_unavailable
   * when the Organisation has no Comgate keys
   * @throws {ServiceUnavailableException} card_payment_unavailable when Comgate fails
   */
  private async startPayment(
    registration: RegistrationEntity,
    amount: number,
    customReturnUrl?: string,
  ): Promise<ExternalV1StartedCardPayment> {
    if (amount <= 0) {
      throw refused('card_payment_nothing_due');
    }

    const credentials = await this.gatewayAccounts.credentials();

    if (credentials === null) {
      throw refused('card_payment_unavailable');
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const [guardian] = await this.registrations.listGuardians(registration.id);
    const returnUrl = customReturnUrl ?? `${this.scheme}://${organisation.subdomain}.${this.domain}/platba?id=\${id}`;
    let created;

    try {
      created = await this.gateway.createPayment({
        credentials,
        referenceId: registration.id,
        amountCzk: amount,
        label: `VS ${registration.variableSymbol}`,
        email: guardian?.email ?? '',
        returnUrl,
      });
    } catch (error) {
      this.logger.warn(
        `Comgate refused a card payment of Registration ${registration.id}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      const code: CardPaymentErrorCode = 'card_payment_unavailable';

      throw new ServiceUnavailableException({ code, message: 'The card gateway failed' });
    }

    await this.cardPayments.create({
      registrationId: registration.id,
      transactionId: created.transactionId,
      amount,
      createdAt: this.clock.now(),
    });

    return { redirectUrl: created.redirectUrl, transactionId: created.transactionId };
  }

  /**
   * Tell how a card payment stands: paid once recorded, or once Comgate reports it paid (then recorded),
   * failed once Comgate cancelled it, else pending.
   * @param registrationId the Registration the payment was started for
   * @param transactionId Comgate's transaction id
   */
  private async stateOf(registrationId: string, transactionId: string): Promise<CardPaymentResult['state']> {
    if (await this.payments.hasGatewayEntry(transactionId)) {
      return 'paid';
    }

    const credentials = await this.gatewayAccounts.credentials();
    const payment =
      credentials === null ? null : await this.gateway.getPayment(credentials, transactionId).catch(() => null);

    if (payment?.status === 'paid' && payment.referenceId === registrationId && payment.amountCzk > 0) {
      await this.ledger.recordGatewayPayment({ registrationId, transactionId, amount: payment.amountCzk });

      return 'paid';
    }

    return payment?.status === 'cancelled' ? 'failed' : 'pending';
  }
}

/**
 * Validate an external caller's card-payment returnUrl against the API key's allowedReturnOrigins and
 * attach Comgate's `id=${id}` placeholder unless the caller already included `${id}`.
 * @param returnUrl caller-supplied return URL
 * @param allowedReturnOrigins allowlisted canonical origins configured on the API key
 * @throws {BadRequestException} return_url_not_allowed when the URL is invalid or its origin is not allowlisted
 */
function buildExternalReturnUrl(returnUrl: string, allowedReturnOrigins: readonly string[]): string {
  const reject = (): BadRequestException => {
    const code: ExternalV1CardPaymentErrorCode = 'return_url_not_allowed';

    return new BadRequestException({ code, message: 'The returnUrl origin is not allowed for this API key' });
  };

  let parsed: URL;

  try {
    parsed = new URL(returnUrl);
  } catch {
    throw reject();
  }

  if (
    parsed.username !== '' ||
    parsed.password !== '' ||
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    !allowedReturnOrigins.includes(parsed.origin)
  ) {
    throw reject();
  }

  if (returnUrl.includes('${id}')) {
    return returnUrl;
  }

  const hashIndex = returnUrl.indexOf('#');
  const beforeHash = hashIndex === -1 ? returnUrl : returnUrl.slice(0, hashIndex);
  const hash = hashIndex === -1 ? '' : returnUrl.slice(hashIndex);
  const separator = beforeHash.includes('?') ? '&' : '?';

  return `${beforeHash}${separator}id=\${id}${hash}`;
}
