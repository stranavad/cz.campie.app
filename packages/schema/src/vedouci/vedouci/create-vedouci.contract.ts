import { z } from 'zod';

import { campParamsSchema } from '@repo/schema/camps';
import { defineEndpoint, emailSchema, requiredText } from '@repo/schema/shared';

import {
  MAX_VEDOUCI_ADDRESS_LENGTH,
  MAX_VEDOUCI_BANK_ACCOUNT_LENGTH,
  MAX_VEDOUCI_BIRTH_NUMBER_LENGTH,
  MAX_VEDOUCI_NAME_LENGTH,
  MAX_VEDOUCI_PHONE_LENGTH,
  MAX_VEDOUCI_ROLE_LENGTH,
  vedouciBirthDateSchema,
  vedouciDetailSchema,
} from './vedouci.resource.ts';

const nullableTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable();

const nullableEmail = z.union([z.literal('').transform(() => null), z.null(), emailSchema]);

export const vedouciFieldsSchema = z.object({
  firstName: requiredText(MAX_VEDOUCI_NAME_LENGTH),
  lastName: requiredText(MAX_VEDOUCI_NAME_LENGTH),
  role: nullableTrimmed(MAX_VEDOUCI_ROLE_LENGTH),
  birthDate: vedouciBirthDateSchema.nullable(),
  // Free text: foreign and pre-1954 staff may not hold a standard 10-digit Czech rodné číslo.
  birthNumber: nullableTrimmed(MAX_VEDOUCI_BIRTH_NUMBER_LENGTH),
  address: nullableTrimmed(MAX_VEDOUCI_ADDRESS_LENGTH),
  email: nullableEmail,
  phone: nullableTrimmed(MAX_VEDOUCI_PHONE_LENGTH),
  bankAccount: nullableTrimmed(MAX_VEDOUCI_BANK_ACCOUNT_LENGTH),
});

export const createVedouciBodySchema = z.object({
  firstName: requiredText(MAX_VEDOUCI_NAME_LENGTH),
  lastName: requiredText(MAX_VEDOUCI_NAME_LENGTH),
  role: nullableTrimmed(MAX_VEDOUCI_ROLE_LENGTH).default(null),
  birthDate: vedouciBirthDateSchema.nullable().default(null),
  birthNumber: nullableTrimmed(MAX_VEDOUCI_BIRTH_NUMBER_LENGTH).default(null),
  address: nullableTrimmed(MAX_VEDOUCI_ADDRESS_LENGTH).default(null),
  email: nullableEmail.default(null),
  phone: nullableTrimmed(MAX_VEDOUCI_PHONE_LENGTH).default(null),
  bankAccount: nullableTrimmed(MAX_VEDOUCI_BANK_ACCOUNT_LENGTH).default(null),
  turnusIds: z.array(z.uuid()).max(100).default([]),
});

export type CreateVedouciBody = z.infer<typeof createVedouciBodySchema>;

export const createVedouciEndpoint = defineEndpoint({
  method: 'POST',
  path: '/camps/:campId/vedouci',
  params: campParamsSchema,
  body: createVedouciBodySchema,
  response: vedouciDetailSchema,
});
