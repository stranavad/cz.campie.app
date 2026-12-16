import { z } from 'zod';

import { calendarDateSchema } from '@repo/schema/shared';

// Categories safe to clean immediately once a Turnus finishes.
export const IMMEDIATE_CLEANUP_CATEGORIES = ['camp_letters', 'vedouci_vypis_scans'] as const;

export type ImmediateCleanupCategory = (typeof IMMEDIATE_CLEANUP_CATEGORIES)[number];

// Categories subject to the 6-month Czech statutory retention period (§ 11 odst. 1 písm. e) zákona č. 258/2000 Sb.)
// or kept as proof (signed_consents).
export const STATUTORY_CLEANUP_CATEGORIES = [
  'health_records',
  'registration_health_note',
  'guardian_uploads',
  'internal_documents',
  'prihlasky',
  'birth_numbers',
  'camp_health_log',
  'signed_consents',
] as const;

export type StatutoryCleanupCategory = (typeof STATUTORY_CLEANUP_CATEGORIES)[number];

// Statutory categories preselected once 6 months have elapsed (and checked by the 6-month Owner reminder):
// signed Consents stay unchecked by default even after 6 months because they serve as legal proof.
export const DEFAULT_STATUTORY_CLEANUP_CATEGORIES = [
  'health_records',
  'registration_health_note',
  'guardian_uploads',
  'internal_documents',
  'prihlasky',
  'birth_numbers',
  'camp_health_log',
] as const;

export const CLEANUP_CATEGORIES = [...IMMEDIATE_CLEANUP_CATEGORIES, ...STATUTORY_CLEANUP_CATEGORIES] as const;

export type CleanupCategory = (typeof CLEANUP_CATEGORIES)[number];

export const cleanupCategorySchema = z.enum(CLEANUP_CATEGORIES);

const countSchema = z.number().int().nonnegative();

export const cleanupCategoryCountsSchema = z.object({
  camp_letters: countSchema,
  vedouci_vypis_scans: countSchema,
  health_records: countSchema,
  registration_health_note: countSchema,
  guardian_uploads: countSchema,
  internal_documents: countSchema,
  prihlasky: countSchema,
  birth_numbers: countSchema,
  camp_health_log: countSchema,
  signed_consents: countSchema,
});

export type CleanupCategoryCounts = z.infer<typeof cleanupCategoryCountsSchema>;

export const turnusCleanupRunSchema = z.object({
  id: z.uuid(),
  categories: z.array(cleanupCategorySchema),
  clearedByAdminId: z.uuid(),
  clearedByName: z.string().nullable(),
  clearedAt: z.iso.datetime(),
});

export type TurnusCleanupRun = z.infer<typeof turnusCleanupRunSchema>;

export const turnusCleanupPreviewSchema = z.object({
  turnusId: z.uuid(),
  turnusName: z.string(),
  endDate: calendarDateSchema,
  finished: z.boolean(),
  statutoryRetainUntil: calendarDateSchema,
  beforeStatutoryDeadline: z.boolean(),
  counts: cleanupCategoryCountsSchema,
  history: z.array(turnusCleanupRunSchema),
});

export type TurnusCleanupPreview = z.infer<typeof turnusCleanupPreviewSchema>;
