import {
  declineCampLetterEndpoint,
  getAdminTurnusCampLettersEndpoint,
  printCampLettersEndpoint,
  printCampLettersTestSheetEndpoint,
  restoreCampLetterEndpoint,
  type CampLetterPrintMode,
  type CampLetterQueue,
} from '@repo/schema/camp-letters';

import { apiClient } from '@/lib/api';

export const campLettersAdminService = {
  listForTurnus: (organisationId: string, turnusId: string, queue: CampLetterQueue, signal?: AbortSignal) =>
    apiClient.request(getAdminTurnusCampLettersEndpoint, {
      organisationId,
      params: { turnusId },
      query: { queue },
      signal,
    }),
  requestPrintBatch: (
    organisationId: string,
    turnusId: string,
    input: {
      readonly mode: CampLetterPrintMode;
      readonly letterIds?: string[];
      readonly markPrinted: boolean;
    },
  ) =>
    apiClient.request(printCampLettersEndpoint, {
      organisationId,
      params: { turnusId },
      body: input,
    }),
  requestTestSheet: (organisationId: string, campId: string) =>
    apiClient.request(printCampLettersTestSheetEndpoint, {
      organisationId,
      params: { campId },
    }),
  decline: (organisationId: string, id: string, reason: string | null) =>
    apiClient.request(declineCampLetterEndpoint, {
      organisationId,
      params: { id },
      body: { reason },
    }),
  restore: (organisationId: string, id: string) =>
    apiClient.request(restoreCampLetterEndpoint, {
      organisationId,
      params: { id },
    }),
};
