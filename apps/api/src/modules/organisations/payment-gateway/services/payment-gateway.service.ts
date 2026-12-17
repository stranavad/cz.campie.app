import { ConflictException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type {
  PaymentGatewayConnectionTestResult,
  PaymentGatewayErrorCode,
  PaymentGatewaySettings,
  PaymentGatewayTestPayment,
  SetPaymentGatewayKeysBody,
} from '@repo/schema/organisations';

import type { Actor } from '../../../../core/audit/actor.ts';
import { AuditService } from '../../../../core/audit/audit.service.ts';
import type { Env } from '../../../../core/config/env.schema.ts';
import { UnitOfWork } from '../../../../core/database/unit-of-work.ts';
import { EncryptionService } from '../../../../core/encryption/encryption.service.ts';
import { Clock } from '../../../../core/ports/clock/clock.port.ts';
import {
  PaymentGateway,
  type PaymentGatewayCredentials,
} from '../../../../core/ports/payment-gateway/payment-gateway.port.ts';
import { OrganisationRepository } from '../../../../repositories/organisations/organisation/organisation.repository.ts';
import { PaymentGatewayAccountRepository } from '../../../../repositories/organisations/payment-gateway-account/payment-gateway-account.repository.ts';

function notConfigured(): ConflictException {
  const code: PaymentGatewayErrorCode = 'payment_gateway_not_configured';

  return new ConflictException({ code, message: 'No Comgate keys are configured' });
}

// The current Organisation's Comgate keys: the secret is stored encrypted, read only to talk to Comgate,
// and never answered, logged or audited. Permission (Owners only) is the route's.
@Injectable()
export class PaymentGatewayService {
  private readonly logger = new Logger(PaymentGatewayService.name);
  private readonly scheme: string;
  private readonly domain: string;

  constructor(
    private readonly accounts: PaymentGatewayAccountRepository,
    private readonly organisations: OrganisationRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly gateway: PaymentGateway,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    config: ConfigService<Env, true>,
  ) {
    this.scheme = config.get('PLATFORM_SCHEME', { infer: true });
    this.domain = config.get('PLATFORM_DOMAIN', { infer: true });
  }

  /**
   * Get the current Organisation's Comgate account and portal setup URLs as an Owner may see them.
   */
  public async get(): Promise<PaymentGatewaySettings> {
    const account = await this.accounts.get();

    return this.settingsWith(account?.merchantId ?? null);
  }

  /**
   * Store the current Organisation's Comgate keys, replacing earlier ones, audited without the secret.
   * @param actor who does it
   * @param body the merchant id and secret
   */
  public async setKeys(actor: Actor, body: SetPaymentGatewayKeysBody): Promise<PaymentGatewaySettings> {
    const before = await this.accounts.get();
    const cipher = await this.encryption.cipher();
    const after = await this.accounts.save({
      merchantId: body.merchantId,
      secret: cipher.encrypt(body.secret),
      updatedAt: this.clock.now(),
    });

    await this.audit.record(actor, {
      action: 'payment_gateway.update',
      target: { type: 'organisation', id: after.organisationId },
      change: { before, after },
    });

    return this.settingsWith(after.merchantId);
  }

  /**
   * Remove the current Organisation's Comgate keys, audited; card payments end with them.
   * @param actor who does it
   */
  public async removeKeys(actor: Actor): Promise<PaymentGatewaySettings> {
    const before = await this.accounts.get();

    if (before !== null) {
      await this.accounts.remove();
      await this.audit.record(actor, {
        action: 'payment_gateway.remove',
        target: { type: 'organisation', id: before.organisationId },
        change: { before, after: null },
      });
    }

    return this.settingsWith(null);
  }

  /**
   * Verify the current Organisation's saved Comgate keys against Comgate without creating a transaction.
   * @throws {ConflictException} payment_gateway_not_configured when no keys are saved
   */
  public async testConnection(): Promise<PaymentGatewayConnectionTestResult> {
    const credentials = await this.credentials();

    if (credentials === null) {
      throw notConfigured();
    }

    return this.gateway.testConnection(credentials);
  }

  /**
   * Create a 1 CZK Comgate sandbox test payment (test=true) to verify checkout creation and redirection
   * end to end without charging real money or touching any Registration ledger.
   * @throws {ConflictException} payment_gateway_not_configured when no keys are saved
   * @throws {ServiceUnavailableException} payment_gateway_test_failed when Comgate rejects the test payment
   */
  public async createTestPayment(): Promise<PaymentGatewayTestPayment> {
    const credentials = await this.credentials();

    if (credentials === null) {
      throw notConfigured();
    }

    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);
    const returnUrl = `${this.scheme}://app.${this.domain}/nastaveni`;

    try {
      const created = await this.gateway.createTestPayment({
        credentials,
        referenceId: `test-${organisation.id.slice(0, 8)}`,
        amountCzk: 1,
        label: 'Test propojeni',
        email: organisation.contactEmail,
        returnUrl,
      });

      return { redirectUrl: created.redirectUrl };
    } catch (error) {
      this.logger.warn(
        `Comgate refused a test payment for Organisation ${organisation.id}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      const code: PaymentGatewayErrorCode = 'payment_gateway_test_failed';

      throw new ServiceUnavailableException({ code, message: 'Comgate refused the test payment' });
    }
  }

  /**
   * Get the current Organisation's Comgate account with its secret decrypted, to talk to Comgate.
   * @returns the account, or null when the Organisation takes no card payments
   */
  public async credentials(): Promise<PaymentGatewayCredentials | null> {
    const account = await this.accounts.get();

    if (account === null) {
      return null;
    }

    return { merchantId: account.merchantId, secret: (await this.encryption.cipher()).decrypt(account.secret) };
  }

  private async settingsWith(merchantId: string | null): Promise<PaymentGatewaySettings> {
    const organisation = await this.organisations.getByIdOrThrow(this.unitOfWork.organisationId);

    return {
      merchantId,
      returnUrl: `${this.scheme}://${organisation.subdomain}.${this.domain}/platba?id=\${id}`,
      webhookUrl: `${this.scheme}://app.${this.domain}/api/webhooks/comgate/${organisation.id}`,
    };
  }
}
