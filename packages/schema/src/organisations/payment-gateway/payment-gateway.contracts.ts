import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

export const PAYMENT_GATEWAY_ERROR_CODES = ['payment_gateway_not_configured', 'payment_gateway_test_failed'] as const;

export type PaymentGatewayErrorCode = (typeof PAYMENT_GATEWAY_ERROR_CODES)[number];

// The Organisation's Comgate account as an Owner sees it: the merchant id and portal URLs, never the secret.
export const paymentGatewaySettingsSchema = z.object({
  // null while the Organisation has no keys: no card payment, bank transfer only.
  merchantId: z.string().nullable(),
  // Return URL to paste into Comgate's paid, cancelled and pending redirect fields.
  returnUrl: z.string(),
  // Push-notification URL to paste into Comgate's "URL pro předání výsledku platby" field.
  webhookUrl: z.string(),
});

export type PaymentGatewaySettings = z.infer<typeof paymentGatewaySettingsSchema>;

// The current Organisation's Comgate account; Owners only.
export const getPaymentGatewaySettingsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/organisation-settings/payment-gateway',
  response: paymentGatewaySettingsSchema,
});

export const setPaymentGatewayKeysBodySchema = z.object({
  merchantId: z
    .string()
    .trim()
    .regex(/^\d{1,16}$/, 'payment_gateway_merchant_invalid'),
  secret: z.string().trim().min(8).max(128),
});

export type SetPaymentGatewayKeysBody = z.infer<typeof setPaymentGatewayKeysBodySchema>;

// Stores the Organisation's Comgate keys encrypted, replacing any earlier ones, audited; the secret is
// never answered again. Owners only.
export const setPaymentGatewayKeysEndpoint = defineEndpoint({
  method: 'PUT',
  path: '/organisation-settings/payment-gateway',
  body: setPaymentGatewayKeysBodySchema,
  response: paymentGatewaySettingsSchema,
});

// Removes the Organisation's Comgate keys, which ends card payments, audited. Owners only.
export const removePaymentGatewayKeysEndpoint = defineEndpoint({
  method: 'DELETE',
  path: '/organisation-settings/payment-gateway',
  response: paymentGatewaySettingsSchema,
});

export const paymentGatewayConnectionTestSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), methodCount: z.number().int().nonnegative() }),
  z.object({ ok: z.literal(false), reason: z.enum(['invalid_credentials', 'gateway_error']) }),
]);

export type PaymentGatewayConnectionTestResult = z.infer<typeof paymentGatewayConnectionTestSchema>;

// Verifies the saved Comgate credentials against Comgate's REST API without creating any transaction. Owners only.
export const testPaymentGatewayConnectionEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation-settings/payment-gateway/test-connection',
  response: paymentGatewayConnectionTestSchema,
  status: 200,
});

export const paymentGatewayTestPaymentSchema = z.object({
  redirectUrl: z.url(),
});

export type PaymentGatewayTestPayment = z.infer<typeof paymentGatewayTestPaymentSchema>;

// Creates a 1 CZK sandbox test payment at Comgate (test=true, no real money charged, never touches any
// Registration ledger) so an Owner can verify the checkout redirect end to end. Owners only.
export const createPaymentGatewayTestPaymentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/organisation-settings/payment-gateway/test-payment',
  response: paymentGatewayTestPaymentSchema,
  status: 201,
});
