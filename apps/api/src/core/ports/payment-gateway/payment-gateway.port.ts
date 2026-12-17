// The gateway account of one Organisation; each Organisation brings its own.
export interface PaymentGatewayCredentials {
  merchantId: string;
  secret: string;
}

export interface CreatePaymentInput {
  credentials: PaymentGatewayCredentials;
  // Our identifier, which the gateway reports back with the payment.
  referenceId: string;
  amountCzk: number;
  // What the payer sees the payment as; at most 16 characters.
  label: string;
  email: string;
  // Where the gateway sends the payer back, paid or not; `${id}` in it stands for the transaction id.
  returnUrl: string;
}

export interface CreatedPayment {
  transactionId: string;
  // Where the guardian is sent to pay.
  redirectUrl: string;
}

export type PaymentStatus = 'pending' | 'paid' | 'cancelled';

// A transaction as the gateway reports it to the account it belongs to.
export interface GatewayPayment {
  transactionId: string;
  status: PaymentStatus;
  referenceId: string;
  amountCzk: number;
}

export type PaymentGatewayConnectionTest =
  | { readonly ok: true; readonly methodCount: number }
  | { readonly ok: false; readonly reason: 'invalid_credentials' | 'gateway_error' };

export abstract class PaymentGateway {
  /**
   * Create a card payment at the gateway.
   * @param input account, amount and what the payment is for
   */
  public abstract createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;

  /**
   * Create a sandbox/test card payment at the gateway without charging real money, to verify the checkout flow.
   * @param input account, amount and what the test payment is for
   */
  public abstract createTestPayment(input: CreatePaymentInput): Promise<CreatedPayment>;

  /**
   * Verify that the account credentials are accepted by the gateway without creating any transaction.
   * @param credentials the account to check
   */
  public abstract testConnection(credentials: PaymentGatewayCredentials): Promise<PaymentGatewayConnectionTest>;

  /**
   * Ask the gateway for one of its transactions; rejects when the gateway cannot be reached, so the caller
   * may try again.
   * @param credentials the account the transaction must belong to
   * @param transactionId the gateway's transaction id
   * @returns the transaction, or null when the account knows no such transaction
   */
  public abstract getPayment(
    credentials: PaymentGatewayCredentials,
    transactionId: string,
  ): Promise<GatewayPayment | null>;
}
