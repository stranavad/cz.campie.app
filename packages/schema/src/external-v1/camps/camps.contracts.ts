import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

export const EXTERNAL_V1_SIBLING_DISCOUNT_MODES = ['every_child', 'from_second_child'] as const;
export type ExternalV1SiblingDiscountMode = (typeof EXTERNAL_V1_SIBLING_DISCOUNT_MODES)[number];

export const EXTERNAL_V1_TURNUS_AVAILABILITIES = [
  'open',
  'not_yet_open',
  'closed_by_window',
  'closed_manually',
  'full',
] as const;
export type ExternalV1TurnusAvailability = (typeof EXTERNAL_V1_TURNUS_AVAILABILITIES)[number];

export const externalV1CampSlugParamsSchema = z.object({
  campSlug: z.string().trim().min(1).max(100),
});

export type ExternalV1CampSlugParams = z.infer<typeof externalV1CampSlugParamsSchema>;

export const externalV1CampSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  websiteUrl: z.string().nullable(),
  description: z.string().nullable(),
  cardPayments: z.boolean(),
  invoiceRequests: z.boolean(),
  hasPublishedForm: z.boolean(),
});

export type ExternalV1CampSummary = z.infer<typeof externalV1CampSummarySchema>;

export const externalV1ListCampsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/v1/camps',
  response: z.array(externalV1CampSummarySchema),
});

export const externalV1CampSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  websiteUrl: z.string().nullable(),
  description: z.string().nullable(),
  contactName: z.string().nullable(),
  contactEmail: z.string(),
  contactPhone: z.string().nullable(),
  accentColour: z.string(),
  cardPayments: z.boolean(),
  invoiceRequests: z.boolean(),
  siblingDiscount: z
    .object({
      amount: z.number().int(),
      appliesTo: z.enum(EXTERNAL_V1_SIBLING_DISCOUNT_MODES),
    })
    .nullable(),
});

export type ExternalV1Camp = z.infer<typeof externalV1CampSchema>;

export const externalV1GetCampEndpoint = defineEndpoint({
  method: 'GET',
  path: '/v1/camps/:campSlug',
  params: externalV1CampSlugParamsSchema,
  response: externalV1CampSchema,
});

export const externalV1TurnusSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  place: z.string(),
  minAge: z.number().int().nullable(),
  maxAge: z.number().int().nullable(),
  websiteUrl: z.string().nullable(),
  basePrice: z.number().int(),
  earlyBirdPrice: z.number().int().nullable(),
  earlyBirdLastDay: z.iso.date().nullable(),
  priceNow: z.number().int(),
  deposit: z.number().int().nullable(),
  opensAt: z.iso.datetime().nullable(),
  closesAt: z.iso.datetime().nullable(),
  availability: z.enum(EXTERNAL_V1_TURNUS_AVAILABILITIES),
  remainingPlaces: z.number().int(),
});

export type ExternalV1Turnus = z.infer<typeof externalV1TurnusSchema>;

export const externalV1ListTurnusyEndpoint = defineEndpoint({
  method: 'GET',
  path: '/v1/camps/:campSlug/turnusy',
  params: externalV1CampSlugParamsSchema,
  response: z.array(externalV1TurnusSchema),
});
