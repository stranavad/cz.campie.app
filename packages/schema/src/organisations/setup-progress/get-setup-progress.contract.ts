import { z } from 'zod';

import { defineEndpoint } from '@repo/schema/shared';

export const getSetupProgressResponseSchema = z.object({
  // Whether the Organisation's bank account is set; the account itself stays with the Owners.
  bankAccount: z.boolean(),
  // The Camp closest to taking Registrations, which the steps below describe; null without a Camp.
  campId: z.uuid().nullable(),
  // Whether the Camp has a description, photo, or notification emails configured.
  campDetails: z.boolean(),
  turnus: z.boolean(),
  registrationForm: z.boolean(),
  // When the organiser completed Wave 1 of the Camp Setup Wizard for this Camp; null until then.
  wizardCompletedAt: z.iso.datetime().nullable(),
  // Wave 2 seasonal preparation milestones derived from live data for this Camp and Organisation.
  seasonal: z.object({
    consents: z.boolean(),
    documents: z.boolean(),
    members: z.boolean(),
  }),
});

export type GetSetupProgressResponse = z.infer<typeof getSetupProgressResponseSchema>;

// What the current Organisation still lacks before its first Registration; Camp settings read.
export const getSetupProgressEndpoint = defineEndpoint({
  method: 'GET',
  path: '/setup-progress',
  response: getSetupProgressResponseSchema,
});
