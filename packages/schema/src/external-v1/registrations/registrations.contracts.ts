import { z } from 'zod';

import { icoSchema, vatIdSchema } from '@repo/schema/organisations';
import { calendarDateSchema, czkSchema, defineEndpoint, emailSchema } from '@repo/schema/shared';

import { externalV1CampSlugParamsSchema } from '../camps/camps.contracts.ts';
import { EXTERNAL_V1_PAYMENT_CHOICES, externalV1AnswersSchema } from '../pricing/price-preview.contracts.ts';

export const EXTERNAL_V1_AMOUNT_DUE_PHASES = ['deposit', 'balance', 'full', 'settled'] as const;
export type ExternalV1AmountDuePhase = (typeof EXTERNAL_V1_AMOUNT_DUE_PHASES)[number];

const optionalText = <T extends z.ZodType<string | null>>(schema: T) =>
  z.union([z.literal('').transform(() => null), z.null(), schema]);

const requiredInvoiceField = (max: number) => z.string().trim().min(1, 'invoice_field_required').max(max);

export const externalV1PaymentInstructionsSchema = z.object({
  account: z.string().nullable(),
  card: z.boolean(),
  phase: z.enum(EXTERNAL_V1_AMOUNT_DUE_PHASES),
  amount: z.number().int(),
  dueDate: calendarDateSchema.nullable(),
  qrPlatba: z.string().nullable(),
  balance: z
    .object({
      amount: z.number().int(),
      dueDate: calendarDateSchema.nullable(),
      outstanding: z.number().int(),
      qrPlatba: z.string().nullable(),
    })
    .nullable(),
  invoiced: z
    .object({
      companyName: z.string(),
      amount: z.number().int(),
    })
    .nullable(),
});

export type ExternalV1PaymentInstructions = z.infer<typeof externalV1PaymentInstructionsSchema>;

export const externalV1InvoiceRequestBodySchema = z.object({
  companyName: requiredInvoiceField(200),
  ico: icoSchema,
  dic: vatIdSchema,
  street: requiredInvoiceField(200),
  city: requiredInvoiceField(100),
  postcode: z
    .string()
    .transform((value) => value.replaceAll(/\s/g, ''))
    .refine((value) => /^\d{5}$/.test(value), 'postcode_invalid'),
  email: optionalText(emailSchema).default(null),
  note: optionalText(requiredInvoiceField(500)).default(null),
  amount: czkSchema.min(1, 'invoice_amount_zero'),
});

export type ExternalV1InvoiceRequestBody = z.infer<typeof externalV1InvoiceRequestBodySchema>;

export const externalV1SubmitRegistrationBodySchema = z.object({
  idempotencyKey: z.uuid(),
  turnusId: z.uuid(),
  submission: z.object({
    registration: externalV1AnswersSchema,
    participants: z.array(externalV1AnswersSchema).min(1).max(20),
  }),
  paymentChoice: z.enum(EXTERNAL_V1_PAYMENT_CHOICES).default('full'),
  discountCode: z.string().trim().max(40).nullable().default(null),
  declarations: z.array(z.object({ id: z.uuid(), accepted: z.boolean() })).max(50),
  invoiceRequest: externalV1InvoiceRequestBodySchema.nullable().default(null),
});

export type ExternalV1SubmitRegistrationBody = z.infer<typeof externalV1SubmitRegistrationBodySchema>;

export const externalV1SubmittedRegistrationSchema = z.object({
  id: z.uuid(),
  variableSymbol: z.string(),
  total: z.number().int(),
  depositTotal: z.number().int().nullable(),
  payment: externalV1PaymentInstructionsSchema,
});

export type ExternalV1SubmittedRegistration = z.infer<typeof externalV1SubmittedRegistrationSchema>;

export const externalV1SubmitRegistrationEndpoint = defineEndpoint({
  method: 'POST',
  path: '/v1/camps/:campSlug/registrations',
  params: externalV1CampSlugParamsSchema,
  body: externalV1SubmitRegistrationBodySchema,
  response: externalV1SubmittedRegistrationSchema,
  status: 201,
});

export const externalV1SubmittedPrihlaskyBodySchema = z.object({
  idempotencyKey: z.uuid(),
});

export type ExternalV1SubmittedPrihlaskyBody = z.infer<typeof externalV1SubmittedPrihlaskyBodySchema>;

export const externalV1DownloadLinkSchema = z.object({
  url: z.url(),
  expiresAt: z.iso.datetime(),
});

export const externalV1SubmittedPrihlaskyResponseSchema = z.object({
  participants: z.array(
    z.object({
      position: z.number().int().nonnegative(),
      prihlaska: externalV1DownloadLinkSchema.nullable(),
    }),
  ),
});

export type ExternalV1SubmittedPrihlaskyResponse = z.infer<typeof externalV1SubmittedPrihlaskyResponseSchema>;

export const externalV1GetSubmittedPrihlaskyEndpoint = defineEndpoint({
  method: 'POST',
  path: '/v1/camps/:campSlug/registrations/prihlasky',
  params: externalV1CampSlugParamsSchema,
  body: externalV1SubmittedPrihlaskyBodySchema,
  response: externalV1SubmittedPrihlaskyResponseSchema,
  status: 200,
});
