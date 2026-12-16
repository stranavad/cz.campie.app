import { z } from 'zod';

import { completeByDaysBeforeStartSchema, healthFormDefinitionShape } from './health-form-definition.ts';

// How many Participants already have an In progress or Filled Health record for the Camp, so the admin is
// warned before confirming publish of a new version.
export const healthFormPublishImpactSchema = z.object({
  inProgressCount: z.number().int().min(0),
  filledCount: z.number().int().min(0),
});

export type HealthFormPublishImpact = z.infer<typeof healthFormPublishImpactSchema>;

// An immutable published version of a Camp's Health record configuration.
export const healthFormVersionSchema = z.object({
  version: z.number().int().min(1),
  definition: healthFormDefinitionShape,
  publishedAt: z.iso.datetime(),
  publishedBy: z.uuid().nullable(),
});

export type HealthFormVersion = z.infer<typeof healthFormVersionSchema>;

// A Camp's Health record configuration as the admin settings UI shows it: the draft being edited,
// recommended complete-by lead days, latest published version, whether the draft differs from it, and the
// publish impact counts.
export const healthFormSchema = z.object({
  campId: z.uuid(),
  completeByDaysBeforeStart: completeByDaysBeforeStartSchema,
  draft: healthFormDefinitionShape,
  latest: healthFormVersionSchema.nullable(),
  draftChanged: z.boolean(),
  impact: healthFormPublishImpactSchema,
});

export type HealthForm = z.infer<typeof healthFormSchema>;

export const HEALTH_FORM_ERROR_CODES = ['health_form_field_changed', 'health_form_definition_invalid'] as const;

export type HealthFormErrorCode = (typeof HEALTH_FORM_ERROR_CODES)[number];
