import { z } from 'zod';

import { generatedPdfJobSchema } from '@repo/schema/documents';
import { defineEndpoint, multilineText } from '@repo/schema/shared';

import {
  adminCampLetterSchema,
  adminTurnusCampLettersSchema,
  CAMP_LETTER_DECLINE_REASON_MAX,
  CAMP_LETTER_MAX_PRINT_BATCH_SIZE,
  CAMP_LETTER_PRINT_MODES,
  CAMP_LETTER_QUEUES,
} from '../camp-letter/camp-letter.resource.ts';

export const adminTurnusCampLettersParamsSchema = z.object({
  turnusId: z.uuid(),
});

export type AdminTurnusCampLettersParams = z.infer<typeof adminTurnusCampLettersParamsSchema>;

export const adminTurnusCampLettersQuerySchema = z.object({
  queue: z.enum(CAMP_LETTER_QUEUES).default('due_today'),
});

export type AdminTurnusCampLettersQuery = z.infer<typeof adminTurnusCampLettersQuerySchema>;

export const adminCampLetterParamsSchema = z.object({
  id: z.uuid(),
});

export type AdminCampLetterParams = z.infer<typeof adminCampLetterParamsSchema>;

export const adminCampLettersTestSheetParamsSchema = z.object({
  campId: z.uuid(),
});

export type AdminCampLettersTestSheetParams = z.infer<typeof adminCampLettersTestSheetParamsSchema>;

export const printCampLettersBodySchema = z.object({
  mode: z.enum(CAMP_LETTER_PRINT_MODES),
  letterIds: z.array(z.uuid()).min(1).max(CAMP_LETTER_MAX_PRINT_BATCH_SIZE).optional(),
  markPrinted: z.boolean().default(true),
});

export type PrintCampLettersBody = z.infer<typeof printCampLettersBodySchema>;

export const declineCampLetterBodySchema = z.object({
  reason: z
    .union([z.literal('').transform(() => null), z.null(), multilineText(CAMP_LETTER_DECLINE_REASON_MAX)])
    .transform((value) => (value === '' ? null : value))
    .default(null),
});

export type DeclineCampLetterBody = z.infer<typeof declineCampLetterBodySchema>;

// Lists a Turnus's Camp letters for one moderation queue (or zero_letters homesick list); Registrations: read.
export const getAdminTurnusCampLettersEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/camp-letters',
  params: adminTurnusCampLettersParamsSchema,
  query: adminTurnusCampLettersQuerySchema,
  response: adminTurnusCampLettersSchema,
});

// Enqueues an async 2x A5 stationery PDF batch (snapshotting exact letterIds[]) and optionally marks those
// exact snapshotted letters as printed; Registrations: read.
export const printCampLettersEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/camp-letters/print',
  params: adminTurnusCampLettersParamsSchema,
  body: printCampLettersBodySchema,
  response: generatedPdfJobSchema,
});

// Enqueues a 2-sample duplex alignment test sheet PDF for a Camp; Registrations: read.
export const printCampLettersTestSheetEndpoint = defineEndpoint({
  method: 'POST',
  path: '/camps/:campId/camp-letters/test-sheet',
  params: adminCampLettersTestSheetParamsSchema,
  response: generatedPdfJobSchema,
});

// Internally declines a pending Camp letter with an optional encrypted reason (never emailing Guardians);
// Registrations: write.
export const declineCampLetterEndpoint = defineEndpoint({
  method: 'POST',
  path: '/camp-letters/:id/decline',
  params: adminCampLetterParamsSchema,
  body: declineCampLetterBodySchema,
  response: adminCampLetterSchema,
});

// Restores a declined Camp letter back to pending; Registrations: write.
export const restoreCampLetterEndpoint = defineEndpoint({
  method: 'POST',
  path: '/camp-letters/:id/restore',
  params: adminCampLetterParamsSchema,
  response: adminCampLetterSchema,
});
