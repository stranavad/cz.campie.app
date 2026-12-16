import {
  getAdminPdfJobEndpoint,
  getGuardianPdfJobEndpoint,
  requestAdminGeneratedDocumentEndpoint,
  requestGuardianGeneratedDocumentEndpoint,
  type GeneratedDocumentTemplate,
} from '@repo/schema/documents';

import { apiClient } from '@/lib/api';

export const pdfJobsService = {
  requestAdminGeneratedDocument: (organisationId: string, participantId: string, template: GeneratedDocumentTemplate) =>
    apiClient.request(requestAdminGeneratedDocumentEndpoint, {
      organisationId,
      params: { participantId, template },
    }),
  getAdminJob: (organisationId: string, jobId: string, signal?: AbortSignal) =>
    apiClient.request(getAdminPdfJobEndpoint, {
      organisationId,
      params: { jobId },
      signal,
    }),
  requestGuardianGeneratedDocument: (
    registrationId: string,
    participantId: string,
    template: GeneratedDocumentTemplate,
  ) =>
    apiClient.request(requestGuardianGeneratedDocumentEndpoint, {
      params: { registrationId, participantId, template },
    }),
  getGuardianJob: (registrationId: string, jobId: string, signal?: AbortSignal) =>
    apiClient.request(getGuardianPdfJobEndpoint, {
      params: { registrationId, jobId },
      signal,
    }),
};
