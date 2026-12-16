import {
  getTurnusPrintoutsEndpoint,
  requestBezinfekcnostVedoucichPrintoutEndpoint,
  requestHealthLogPrintoutEndpoint,
  requestHealthSummaryMedicPrintoutEndpoint,
  requestHealthSummaryOddilyPrintoutEndpoint,
  requestKartaOddiluPrintoutEndpoint,
  requestMedicationSchedulePrintoutEndpoint,
  requestNastupniListinaEndpoint,
  requestNesouhlasyPrintoutEndpoint,
  requestOddilyOverviewPrintoutEndpoint,
  type ClinicalPrintoutGroupBy,
} from '@repo/schema/printouts';

import { apiClient } from '@/lib/api';

export const printoutsService = {
  getForTurnus: (organisationId: string, turnusId: string, signal?: AbortSignal) =>
    apiClient.request(getTurnusPrintoutsEndpoint, {
      organisationId,
      params: { turnusId },
      signal,
    }),
  requestNastupniListina: (organisationId: string, turnusId: string, boardingPlaceId: string | null) =>
    apiClient.request(requestNastupniListinaEndpoint, {
      organisationId,
      params: { turnusId },
      body: { boardingPlaceId },
    }),
  requestNesouhlasy: (organisationId: string, turnusId: string) =>
    apiClient.request(requestNesouhlasyPrintoutEndpoint, {
      organisationId,
      params: { turnusId },
    }),
  requestOddilyOverview: (organisationId: string, turnusId: string) =>
    apiClient.request(requestOddilyOverviewPrintoutEndpoint, {
      organisationId,
      params: { turnusId },
    }),
  requestKartaOddilu: (organisationId: string, turnusId: string) =>
    apiClient.request(requestKartaOddiluPrintoutEndpoint, {
      organisationId,
      params: { turnusId },
    }),
  requestHealthSummaryMedic: (organisationId: string, turnusId: string, groupBy: ClinicalPrintoutGroupBy) =>
    apiClient.request(requestHealthSummaryMedicPrintoutEndpoint, {
      organisationId,
      params: { turnusId },
      body: { groupBy },
    }),
  requestHealthSummaryOddily: (organisationId: string, turnusId: string) =>
    apiClient.request(requestHealthSummaryOddilyPrintoutEndpoint, {
      organisationId,
      params: { turnusId },
    }),
  requestMedicationSchedule: (organisationId: string, turnusId: string, groupBy: ClinicalPrintoutGroupBy) =>
    apiClient.request(requestMedicationSchedulePrintoutEndpoint, {
      organisationId,
      params: { turnusId },
      body: { groupBy },
    }),
  requestHealthLog: (organisationId: string, turnusId: string, includeCancelled: boolean) =>
    apiClient.request(requestHealthLogPrintoutEndpoint, {
      organisationId,
      params: { turnusId },
      body: { includeCancelled },
    }),
  requestBezinfekcnostVedoucich: (organisationId: string, turnusId: string) =>
    apiClient.request(requestBezinfekcnostVedoucichPrintoutEndpoint, {
      organisationId,
      params: { turnusId },
    }),
};
