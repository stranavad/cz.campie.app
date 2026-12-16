import { z } from 'zod';

import { generatedPdfJobSchema, OPERATIONAL_PRINTOUT_KINDS } from '@repo/schema/documents';
import { defineEndpoint } from '@repo/schema/shared';

export const PRINTOUT_ERROR_CODES = ['printout_module_disabled', 'printout_boarding_place_invalid'] as const;

export type PrintoutErrorCode = (typeof PRINTOUT_ERROR_CODES)[number];

export const OWN_BOARDING_PLACE_ID = 'own';
export const UNSET_BOARDING_PLACE_ID = 'unset';

export const printoutBoardingPlaceSchema = z.object({
  id: z.string(),
  // Null for the standard `own` ("Vlastní doprava") and `unset` ("Neuvedeno") buckets.
  label: z.string().nullable(),
});

export type PrintoutBoardingPlace = z.infer<typeof printoutBoardingPlaceSchema>;

export const turnusPrintoutsSchema = z.object({
  turnusId: z.uuid(),
  campName: z.string(),
  turnusName: z.string(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  modules: z.object({
    consents: z.boolean(),
    oddily: z.boolean(),
  }),
  oddilyCount: z.number().int(),
  // Populated only when the admin holds Registrations read; false/empty otherwise.
  transportEnabled: z.boolean(),
  boardingPlaces: z.array(printoutBoardingPlaceSchema),
  availableKinds: z.array(z.enum(OPERATIONAL_PRINTOUT_KINDS)),
  // True when the requesting admin holds both Oddíly read and Registrations read.
  kartaOddiluIncludesGuardianPhones: z.boolean(),
});

export type TurnusPrintouts = z.infer<typeof turnusPrintoutsSchema>;

export const turnusPrintoutsParamsSchema = z.object({
  turnusId: z.uuid(),
});

export type TurnusPrintoutsParams = z.infer<typeof turnusPrintoutsParamsSchema>;

export const requestNastupniListinaBodySchema = z.object({
  // Optional single boarding place filter: a configured option id, `own`, or `unset`. Omitted/null prints all.
  boardingPlaceId: z.string().trim().min(1).max(100).nullable().optional(),
});

export type RequestNastupniListinaBody = z.infer<typeof requestNastupniListinaBodySchema>;

// Metadata and available printouts for the Selected Turnus, filtered by enabled Camp modules and the admin's
// permissions; Registrations read or Oddíly read.
export const getTurnusPrintoutsEndpoint = defineEndpoint({
  method: 'GET',
  path: '/turnusy/:turnusId/printouts',
  params: turnusPrintoutsParamsSchema,
  response: turnusPrintoutsSchema,
});

// Enqueue Nástupní listina PDF for a Turnus (optionally filtered to one boarding place); Registrations read.
export const requestNastupniListinaEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/nastupni-listina',
  params: turnusPrintoutsParamsSchema,
  body: requestNastupniListinaBodySchema,
  response: generatedPdfJobSchema,
});

// Enqueue Přehled nesouhlasů PDF for a Turnus; Registrations read or Oddíly read; requires consents module on.
export const requestNesouhlasyPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/nesouhlasy',
  params: turnusPrintoutsParamsSchema,
  response: generatedPdfJobSchema,
});

// Enqueue Přehled oddílů PDF for a Turnus; Oddíly read; requires oddily module on.
export const requestOddilyOverviewPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/oddily-overview',
  params: turnusPrintoutsParamsSchema,
  response: generatedPdfJobSchema,
});

// Enqueue Karta oddílu PDF for a Turnus (1 A4 sheet per Oddíl); Oddíly read; requires oddily module on.
// Guardian phone column is included strictly when the admin also holds Registrations read.
export const requestKartaOddiluPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/karta-oddilu',
  params: turnusPrintoutsParamsSchema,
  response: generatedPdfJobSchema,
});
