import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

import { externalV1CampSlugParamsSchema } from '../camps/camps.contracts.ts';

export const EXTERNAL_V1_PAYMENT_CHOICES = ['full', 'deposit'] as const;
export type ExternalV1PaymentChoice = (typeof EXTERNAL_V1_PAYMENT_CHOICES)[number];

export const EXTERNAL_V1_PRICE_LINE_KINDS = [
  'base_price',
  'early_bird_price',
  'paid_extra',
  'claimed_discount',
  'sibling_discount',
  'discount_code',
  'zero_floor',
] as const;
export type ExternalV1PriceLineKind = (typeof EXTERNAL_V1_PRICE_LINE_KINDS)[number];

export const EXTERNAL_V1_DISCOUNT_CODE_CHECKS = ['applied', 'expired', 'exhausted', 'inactive', 'unknown'] as const;
export type ExternalV1DiscountCodeCheck = (typeof EXTERNAL_V1_DISCOUNT_CODE_CHECKS)[number];

export const externalV1AnswerValueSchema = z.union([
  z.string().max(10_000),
  z.number(),
  z.boolean(),
  z.array(z.string().max(100)).max(50),
  z.null(),
]);

export const externalV1AnswersSchema = z.record(z.string().max(100), externalV1AnswerValueSchema);

export const externalV1PreviewPriceBodySchema = z.object({
  turnusId: z.uuid(),
  submission: z.object({
    registration: externalV1AnswersSchema,
    participants: z.array(externalV1AnswersSchema).max(20),
  }),
  paymentChoice: z.enum(EXTERNAL_V1_PAYMENT_CHOICES).default('full'),
  discountCode: z.string().trim().max(40).nullable().default(null),
});

export type ExternalV1PreviewPriceBody = z.infer<typeof externalV1PreviewPriceBodySchema>;

export const externalV1PriceLineSchema = z.object({
  kind: z.enum(EXTERNAL_V1_PRICE_LINE_KINDS),
  participant: z.number().int().nullable(),
  label: z.string().nullable(),
  amount: z.number().int(),
});

export const externalV1PreviewPriceResponseSchema = z.object({
  lines: z.array(externalV1PriceLineSchema),
  total: z.number().int(),
  depositAvailable: z.boolean(),
  depositTotal: z.number().int().nullable(),
  discountCode: z.enum(EXTERNAL_V1_DISCOUNT_CODE_CHECKS).nullable(),
});

export type ExternalV1PreviewPriceResponse = z.infer<typeof externalV1PreviewPriceResponseSchema>;

export const externalV1PreviewPriceEndpoint = defineEndpoint({
  method: 'POST',
  path: '/v1/camps/:campSlug/price-preview',
  params: externalV1CampSlugParamsSchema,
  body: externalV1PreviewPriceBodySchema,
  response: externalV1PreviewPriceResponseSchema,
  status: 200,
});
