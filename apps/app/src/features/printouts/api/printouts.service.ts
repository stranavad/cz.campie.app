import {
  getTurnusPrintoutsEndpoint,
  requestKartaOddiluPrintoutEndpoint,
  requestNastupniListinaEndpoint,
  requestNesouhlasyPrintoutEndpoint,
  requestOddilyOverviewPrintoutEndpoint,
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
};
