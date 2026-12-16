import { z } from 'zod';

import { generatedPdfJobSchema, TURNUS_PRINTOUT_KINDS } from '@repo/schema/documents';
import { defineEndpoint } from '@repo/schema/shared';

export const PRINTOUT_ERROR_CODES = ['printout_module_disabled', 'printout_boarding_place_invalid'] as const;

export type PrintoutErrorCode = (typeof PRINTOUT_ERROR_CODES)[number];

export const OWN_BOARDING_PLACE_ID = 'own';
export const UNSET_BOARDING_PLACE_ID = 'unset';

export const CLINICAL_PRINTOUT_GROUP_BY = ['alphabetical', 'oddil'] as const;

export type ClinicalPrintoutGroupBy = (typeof CLINICAL_PRINTOUT_GROUP_BY)[number];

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
    healthRecord: z.boolean(),
    campHealthLog: z.boolean(),
    vedouci: z.boolean(),
  }),
  oddilyCount: z.number().int(),
  // Populated when the Camp's Vedoucí module is on and the admin holds Health read or Vedoucí read; 0 otherwise.
  vedouciCount: z.number().int(),
  // Populated only when the admin holds Registrations read; false/empty otherwise.
  transportEnabled: z.boolean(),
  boardingPlaces: z.array(printoutBoardingPlaceSchema),
  availableKinds: z.array(z.enum(TURNUS_PRINTOUT_KINDS)),
  // True when the requesting admin holds both Oddíly read and Registrations read.
  kartaOddiluIncludesGuardianPhones: z.boolean(),
});

export type TurnusPrintouts = z.infer<typeof turnusPrintoutsSchema>;

export const turnusPrintoutsParamsSchema = z.object({
  turnusId: z.uuid(),
});

export type TurnusPrintoutsParams = z.infer<typeof turnusPrintoutsParamsSchema>;

export const participantPrintoutParamsSchema = z.object({
  participantId: z.uuid(),
});

export type ParticipantPrintoutParams = z.infer<typeof participantPrintoutParamsSchema>;

export const requestNastupniListinaBodySchema = z.object({
  // Optional single boarding place filter: a configured option id, `own`, or `unset`. Omitted/null prints all.
  boardingPlaceId: z.string().trim().min(1).max(100).nullable().optional(),
});

export type RequestNastupniListinaBody = z.infer<typeof requestNastupniListinaBodySchema>;

export const requestGroupedClinicalPrintoutBodySchema = z.object({
  groupBy: z.enum(CLINICAL_PRINTOUT_GROUP_BY).optional(),
});

export type RequestGroupedClinicalPrintoutBody = z.infer<typeof requestGroupedClinicalPrintoutBodySchema>;

export const requestHealthLogPrintoutBodySchema = z.object({
  includeCancelled: z.boolean().optional(),
});

export type RequestHealthLogPrintoutBody = z.infer<typeof requestHealthLogPrintoutBodySchema>;

// Metadata and available printouts for the Selected Turnus, filtered by enabled Camp modules and the admin's
// permissions; Registrations read, Oddíly read, Health read or Vedoucí read.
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

// Enqueue Zdravotní přehled pro zdravotníka PDF for a Turnus; Health read; audited as health_printout.create.
export const requestHealthSummaryMedicPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/health-summary-medic',
  params: turnusPrintoutsParamsSchema,
  body: requestGroupedClinicalPrintoutBodySchema,
  response: generatedPdfJobSchema,
});

// Enqueue privacy-minimized Zdravotní přehled pro vedoucí oddílů PDF (1 section/page break per Oddíl);
// Health read; requires oddily module on; audited as health_printout.create.
export const requestHealthSummaryOddilyPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/health-summary-oddily',
  params: turnusPrintoutsParamsSchema,
  response: generatedPdfJobSchema,
});

// Enqueue landscape A4 Rozpis podávání léků PDF (only selfAdminister: false medications); Health read;
// requires healthRecord module on; audited as health_printout.create.
export const requestMedicationSchedulePrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/medication-schedule',
  params: turnusPrintoutsParamsSchema,
  body: requestGroupedClinicalPrintoutBodySchema,
  response: generatedPdfJobSchema,
});

// Enqueue Zdravotnický deník turnusu PDF (decrypted chronological Health incidents + Ticks + optional storno
// appendix); Health read; requires campHealthLog module on; audited as health_printout.create.
export const requestHealthLogPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/health-log',
  params: turnusPrintoutsParamsSchema,
  body: requestHealthLogPrintoutBodySchema,
  response: generatedPdfJobSchema,
});

// Enqueue single-child Přehled klíšťat pro rodiče při odjezdu A4 slip with vector SVG body diagram;
// Health read; requires campHealthLog module on; Registered Participants only; audited as health_printout.create.
export const requestTickDepartureSlipPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/participants/:participantId/printouts/tick-departure-slip',
  params: participantPrintoutParamsSchema,
  response: generatedPdfJobSchema,
});

// Enqueue portrait A4 Bezinfekčnost vedoucích sheet for Turnus-assigned Vedoucí (Datum narození only, never
// rodné číslo); Health read or Vedoucí read; requires vedouci module on.
export const requestBezinfekcnostVedoucichPrintoutEndpoint = defineEndpoint({
  method: 'POST',
  path: '/turnusy/:turnusId/printouts/bezinfekcnost-vedoucich',
  params: turnusPrintoutsParamsSchema,
  response: generatedPdfJobSchema,
});
