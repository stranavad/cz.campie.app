import { z } from 'zod';

// Configurable states for the Health record's dedicated built-in sections (outside the flat form engine).
export const HEALTH_MEDICATIONS_STATES = ['off', 'optional', 'required'] as const;

export type HealthMedicationsState = (typeof HEALTH_MEDICATIONS_STATES)[number];

export const HEALTH_ATTACHMENTS_STATES = ['off', 'optional'] as const;

export type HealthAttachmentsState = (typeof HEALTH_ATTACHMENTS_STATES)[number];

export const HEALTH_MEDICATION_MAX_COUNT = 20;
export const HEALTH_MEDICATION_NAME_MAX = 200;
export const HEALTH_MEDICATION_DOSAGE_MAX = 200;
export const HEALTH_MEDICATION_PURPOSE_MAX = 500;

export const HEALTH_ATTACHMENT_MAX_COUNT = 10;
export const HEALTH_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const HEALTH_ATTACHMENT_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;

export type HealthAttachmentContentType = (typeof HEALTH_ATTACHMENT_CONTENT_TYPES)[number];

/**
 * Narrow a file content type to one allowed for Health record attachments.
 * @param value the content type string
 */
export function isHealthAttachmentContentType(value: string): value is HealthAttachmentContentType {
  return (HEALTH_ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(value);
}

export const healthMedicationSchema = z.object({
  name: z.string().trim().min(1).max(HEALTH_MEDICATION_NAME_MAX),
  dosage: z.string().trim().min(1).max(HEALTH_MEDICATION_DOSAGE_MAX),
  purpose: z.string().trim().max(HEALTH_MEDICATION_PURPOSE_MAX).nullable().optional(),
  selfAdminister: z.boolean(),
});

export type HealthMedicationInput = z.input<typeof healthMedicationSchema>;

export interface HealthMedication {
  readonly name: string;
  readonly dosage: string;
  readonly purpose: string | null;
  readonly selfAdminister: boolean;
}

export const healthMedicationsSchema = z.array(healthMedicationSchema).max(HEALTH_MEDICATION_MAX_COUNT);
