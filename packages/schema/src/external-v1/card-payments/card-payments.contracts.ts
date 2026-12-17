import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { externalV1PaymentInstructionsSchema } from '../registrations/registrations.contracts.ts';

export const EXTERNAL_V1_CARD_PAYMENT_STATES = ['paid', 'pending', 'failed'] as const;
export type ExternalV1CardPaymentState = (typeof EXTERNAL_V1_CARD_PAYMENT_STATES)[number];

export const EXTERNAL_V1_CARD_PAYMENT_ERROR_CODES = [
  'return_url_not_allowed',
  'card_payment_unavailable',
  'card_payment_nothing_due',
] as const;
export type ExternalV1CardPaymentErrorCode = (typeof EXTERNAL_V1_CARD_PAYMENT_ERROR_CODES)[number];

export const externalV1StartCardPaymentBodySchema = z.object({
  idempotencyKey: z.uuid(),
  returnUrl: z.string().trim().min(1).max(2000).optional(),
});

export type ExternalV1StartCardPaymentBody = z.infer<typeof externalV1StartCardPaymentBodySchema>;

export const externalV1StartedCardPaymentSchema = z.object({
  redirectUrl: z.url(),
  transactionId: z.string().min(1),
});

export type ExternalV1StartedCardPayment = z.infer<typeof externalV1StartedCardPaymentSchema>;

export const externalV1StartCardPaymentEndpoint = defineEndpoint({
  method: 'POST',
  path: '/v1/card-payments',
  body: externalV1StartCardPaymentBodySchema,
  response: externalV1StartedCardPaymentSchema,
  status: 201,
});

export const externalV1CardPaymentResultParamsSchema = z.object({
  transactionId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
});

export type ExternalV1CardPaymentResultParams = z.infer<typeof externalV1CardPaymentResultParamsSchema>;

export const externalV1CardPaymentResultSchema = z.object({
  state: z.enum(EXTERNAL_V1_CARD_PAYMENT_STATES),
  amount: z.number().int(),
  registrationId: z.uuid(),
  variableSymbol: z.string(),
  firstNames: z.array(z.string()),
  payment: externalV1PaymentInstructionsSchema.nullable(),
});

export type ExternalV1CardPaymentResult = z.infer<typeof externalV1CardPaymentResultSchema>;

export const externalV1GetCardPaymentResultEndpoint = defineEndpoint({
  method: 'GET',
  path: '/v1/card-payments/:transactionId',
  params: externalV1CardPaymentResultParamsSchema,
  response: externalV1CardPaymentResultSchema,
});
