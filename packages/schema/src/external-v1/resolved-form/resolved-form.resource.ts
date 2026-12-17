import { z } from 'zod';

export const EXTERNAL_V1_FIELD_KINDS = ['core', 'standard', 'custom'] as const;
export type ExternalV1FieldKind = (typeof EXTERNAL_V1_FIELD_KINDS)[number];

export const EXTERNAL_V1_FIELD_SCOPES = ['registration', 'participant'] as const;
export type ExternalV1FieldScope = (typeof EXTERNAL_V1_FIELD_SCOPES)[number];

export const EXTERNAL_V1_FIELD_TYPES = [
  'short_text',
  'long_text',
  'email',
  'phone',
  'date',
  'birth_number',
  'number',
  'yes_no',
  'single_choice',
  'multiple_choice',
] as const;
export type ExternalV1FieldType = (typeof EXTERNAL_V1_FIELD_TYPES)[number];

export const externalV1FieldOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
  surcharge: z.number().int().nullable(),
  needsVerification: z.boolean(),
});

export type ExternalV1FieldOption = z.infer<typeof externalV1FieldOptionSchema>;

export const externalV1ResolvedFieldSchema = z.object({
  key: z.string(),
  kind: z.enum(EXTERNAL_V1_FIELD_KINDS),
  scope: z.enum(EXTERNAL_V1_FIELD_SCOPES),
  type: z.enum(EXTERNAL_V1_FIELD_TYPES),
  label: z.string(),
  hint: z.string().nullable(),
  required: z.boolean(),
  surcharge: z.number().int().nullable(),
  needsVerification: z.boolean(),
  options: z.array(externalV1FieldOptionSchema).nullable(),
});

export type ExternalV1ResolvedField = z.infer<typeof externalV1ResolvedFieldSchema>;

export const externalV1DeclarationSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  mandatory: z.boolean(),
  url: z.string().nullable(),
  hasFile: z.boolean(),
});

export type ExternalV1Declaration = z.infer<typeof externalV1DeclarationSchema>;

export const externalV1RegistrationFormSchema = z.object({
  version: z.number().int().positive(),
  publishedAt: z.iso.datetime(),
  maxParticipants: z.number().int().positive(),
  fields: z.array(externalV1ResolvedFieldSchema),
  declarations: z.array(externalV1DeclarationSchema),
});

export type ExternalV1RegistrationForm = z.infer<typeof externalV1RegistrationFormSchema>;
