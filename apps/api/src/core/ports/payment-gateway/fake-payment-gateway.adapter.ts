import { randomUUID } from 'node:crypto';

import {
  PaymentGateway,
  type CreatedPayment,
  type CreatePaymentInput,
  type GatewayPayment,
  type PaymentGatewayConnectionTest,
  type PaymentGatewayCredentials,
  type PaymentStatus,
} from './payment-gateway.port.ts';

interface FakeTransaction {
  readonly input: CreatePaymentInput;
  status: PaymentStatus;
}

// Accepts every payment and reports it pending until a test settles it; nothing is charged and nothing
// leaves the process. Keeps every created payment so a test can read what the app asked for, and knows a
// transaction only to the account that created it, as the gateway does.
export class FakePaymentGateway extends PaymentGateway {
  public readonly created: (CreatedPayment & { input: CreatePaymentInput })[] = [];
  public readonly testPaymentsCreated: (CreatedPayment & { input: CreatePaymentInput })[] = [];
  // Set by a test to make the gateway refuse every new payment or connection test, as an outage would.
  public failing = false;
  // Set by a test to make connection tests reject credentials.
  public invalidCredentials = false;
  private readonly transactions = new Map<string, FakeTransaction>();

  public createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    if (this.failing) {
      return Promise.reject(new Error('The fake payment gateway is failing'));
    }

    const transactionId = `FAKE-${randomUUID()}`;
    const payment = { transactionId, redirectUrl: `https://payment-gateway.invalid/pay/${transactionId}` };

    this.created.push({ input: structuredClone(input), ...payment });
    this.transactions.set(transactionId, { input: structuredClone(input), status: 'pending' });

    return Promise.resolve(payment);
  }

  public createTestPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    if (this.failing) {
      return Promise.reject(new Error('The fake payment gateway is failing'));
    }

    const transactionId = `FAKE-TEST-${randomUUID()}`;
    const payment = { transactionId, redirectUrl: `https://payment-gateway.invalid/test-pay/${transactionId}` };

    this.testPaymentsCreated.push({ input: structuredClone(input), ...payment });

    return Promise.resolve(payment);
  }

  public testConnection(_credentials: PaymentGatewayCredentials): Promise<PaymentGatewayConnectionTest> {
    if (this.invalidCredentials) {
      return Promise.resolve({ ok: false, reason: 'invalid_credentials' });
    }

    if (this.failing) {
      return Promise.resolve({ ok: false, reason: 'gateway_error' });
    }

    return Promise.resolve({ ok: true, methodCount: 2 });
  }

  public getPayment(credentials: PaymentGatewayCredentials, transactionId: string): Promise<GatewayPayment | null> {
    const transaction = this.transactions.get(transactionId);

    if (
      transaction === undefined ||
      transaction.input.credentials.merchantId !== credentials.merchantId ||
      transaction.input.credentials.secret !== credentials.secret
    ) {
      return Promise.resolve(null);
    }

    return Promise.resolve({
      transactionId,
      status: transaction.status,
      referenceId: transaction.input.referenceId,
      amountCzk: transaction.input.amountCzk,
    });
  }

  /**
   * Settle a created transaction as the payer would: paid, or cancelled.
   * @param transactionId the transaction
   * @param status its new status
   */
  public settle(transactionId: string, status: PaymentStatus): void {
    const transaction = this.transactions.get(transactionId);

    if (transaction === undefined) {
      throw new Error(`The fake gateway created no transaction ${transactionId}`);
    }

    transaction.status = status;
  }
}
