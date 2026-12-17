import { Logger } from '@nestjs/common';
import { z } from 'zod';

import {
  PaymentGateway,
  type CreatedPayment,
  type CreatePaymentInput,
  type GatewayPayment,
  type PaymentGatewayConnectionTest,
  type PaymentGatewayCredentials,
  type PaymentStatus,
} from './payment-gateway.port.ts';

const COMGATE_URL = 'https://payments.comgate.cz/v2.0';
// Short: a notification waits for it inside its transaction.
const TIMEOUT_MS = 5000;

const okCodeSchema = z.union([z.literal(0), z.literal('0')]);

// Comgate redirects payers across its own payment subdomains (pay1.comgate.cz, pay2.comgate.cz,
// payments.comgate.cz, ...); only HTTPS URLs on a comgate.cz subdomain are accepted.
const createdSchema = z.object({
  code: okCodeSchema,
  transId: z.string().min(1),
  redirect: z.url({ protocol: /^https$/, hostname: /^[a-z0-9-]+\.comgate\.cz$/ }),
});
const answerSchema = z.object({ code: z.coerce.number(), message: z.string().optional() });
const methodsSchema = z.object({ methods: z.array(z.unknown()) });

const paymentSchema = z.object({
  code: okCodeSchema,
  transId: z.string(),
  status: z.enum(['PENDING', 'PAID', 'CANCELLED', 'AUTHORIZED']),
  refId: z.string(),
  // In haléře, sometimes as a string; payments are created in whole CZK.
  price: z.coerce
    .number()
    .int()
    .positive()
    .refine((price) => price % 100 === 0),
  curr: z.literal('CZK'),
  test: z.union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')]).optional(),
});

const STATUSES = {
  PENDING: 'pending',
  AUTHORIZED: 'pending',
  PAID: 'paid',
  CANCELLED: 'cancelled',
} as const satisfies Record<z.infer<typeof paymentSchema>['status'], PaymentStatus>;

/**
 * The Basic authorization of an Organisation's Comgate account.
 * @param credentials the account
 */
function authorizationOf({ merchantId, secret }: PaymentGatewayCredentials): string {
  return `Basic ${Buffer.from(`${merchantId}:${secret}`).toString('base64')}`;
}

/**
 * Summarise a Zod validation failure by its field paths, without echoing sensitive values.
 * @param error the parse error
 */
function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => (issue.path.length > 0 ? issue.path.join('.') : 'root')).join(', ');
}

/**
 * Summarise a failed Comgate response without leaking secrets or payer data.
 * @param status HTTP status
 * @param body parsed JSON body, if any
 * @param parseError Zod error when the status looked successful
 */
function describeCreateFailure(status: number, body: unknown, parseError?: z.ZodError): string {
  const answer = answerSchema.safeParse(body);

  if (answer.success && answer.data.code !== 0) {
    const detail = answer.data.message === undefined ? '' : `: ${answer.data.message}`;

    return `HTTP ${status}, code ${answer.data.code}${detail}`;
  }

  if (parseError !== undefined) {
    return `HTTP ${status}, unexpected shape (${formatIssues(parseError)})`;
  }

  return `HTTP ${status}`;
}

// Comgate's REST API (v2.0), with each Organisation's own account. Logs transaction ids and statuses
// only, never a secret or the payer's email.
export class ComgatePaymentGateway extends PaymentGateway {
  private readonly logger = new Logger(ComgatePaymentGateway.name);

  constructor(private readonly options: { readonly testPayments: boolean }) {
    super();

    if (options.testPayments) {
      this.logger.warn('Comgate sends test payments: no live card payment will be recorded');
    }
  }

  public async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    return this.requestCreatePayment(input, this.options.testPayments);
  }

  public async createTestPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    return this.requestCreatePayment(input, true);
  }

  public async testConnection(credentials: PaymentGatewayCredentials): Promise<PaymentGatewayConnectionTest> {
    let response: Response;

    try {
      response = await fetch(`${COMGATE_URL}/method.json`, {
        headers: { authorization: authorizationOf(credentials) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        `Comgate connection test failed to reach gateway: ${error instanceof Error ? error.message : 'unknown'}`,
      );

      return { ok: false, reason: 'gateway_error' };
    }

    if (response.status === 401 || response.status === 403) {
      this.logger.warn(`Comgate connection test rejected credentials (HTTP ${response.status})`);

      return { ok: false, reason: 'invalid_credentials' };
    }

    const body: unknown = await response.json().catch(() => null);
    const parsed = methodsSchema.safeParse(body);

    if (!response.ok || !parsed.success) {
      const detail = describeCreateFailure(response.status, body, parsed.success ? undefined : parsed.error);
      this.logger.warn(`Comgate connection test failed (${detail})`);

      return { ok: false, reason: 'gateway_error' };
    }

    return { ok: true, methodCount: parsed.data.methods.length };
  }

  public async getPayment(
    credentials: PaymentGatewayCredentials,
    transactionId: string,
  ): Promise<GatewayPayment | null> {
    const response = await fetch(`${COMGATE_URL}/payment/transId/${encodeURIComponent(transactionId)}.json`, {
      headers: { authorization: authorizationOf(credentials) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (response.status >= 500) {
      throw new Error(`Comgate could not report transaction ${transactionId} (HTTP ${response.status})`);
    }

    const body: unknown = await response.json().catch(() => null);
    const answer = answerSchema.safeParse(body);

    // Comgate answers a transaction of another account, or none, as an error.
    if (!response.ok || !answer.success || answer.data.code !== 0) {
      this.logger.warn(`Comgate knows no transaction ${transactionId} for this account (HTTP ${response.status})`);

      return null;
    }

    // A transaction Comgate reports in a shape not understood is not taken as unknown: failing makes
    // Comgate repeat the notification, and the error log asks for a look.
    const payment = paymentSchema.safeParse(body);

    if (!payment.success) {
      throw new Error(
        `Comgate reported transaction ${transactionId} in an unexpected shape (${formatIssues(payment.error)})`,
      );
    }

    // A test payment is no money; a live deployment never records one, nor a test deployment a real one.
    if ((payment.data.test ?? false) !== this.options.testPayments) {
      this.logger.warn(
        `Comgate transaction ${transactionId} is ${payment.data.test === true ? 'a test' : 'a live'} payment`,
      );

      return null;
    }

    return {
      transactionId: payment.data.transId,
      status: STATUSES[payment.data.status],
      referenceId: payment.data.refId,
      amountCzk: payment.data.price / 100,
    };
  }

  private async requestCreatePayment(input: CreatePaymentInput, test: boolean): Promise<CreatedPayment> {
    const response = await fetch(`${COMGATE_URL}/payment.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: authorizationOf(input.credentials) },
      body: JSON.stringify({
        test,
        price: input.amountCzk * 100,
        curr: 'CZK',
        label: input.label,
        refId: input.referenceId,
        method: 'ALL',
        email: input.email,
        url_paid: input.returnUrl,
        url_cancelled: input.returnUrl,
        url_pending: input.returnUrl,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await response.json().catch(() => null);
    const created = createdSchema.safeParse(body);

    if (!response.ok || !created.success) {
      const detail = describeCreateFailure(response.status, body, created.success ? undefined : created.error);

      throw new Error(`Comgate refused to create a payment (${detail})`);
    }

    return { transactionId: created.data.transId, redirectUrl: created.data.redirect };
  }
}
