import {
  getAdminPdfJobEndpoint,
  getGuardianPdfJobEndpoint,
  requestAdminConfirmationPdfEndpoint,
  requestAdminGeneratedDocumentEndpoint,
  requestGuardianConfirmationPdfEndpoint,
  requestGuardianGeneratedDocumentEndpoint,
  type ConfirmationDocumentKind,
  type GeneratedDocumentTemplate,
} from '@repo/schema/documents';

import { apiClient } from '@/lib/api';

export const pdfJobsService = {
  requestAdminGeneratedDocument: (organisationId: string, participantId: string, template: GeneratedDocumentTemplate) =>
    apiClient.request(requestAdminGeneratedDocumentEndpoint, {
      organisationId,
      params: { participantId, template },
    }),
  requestAdminConfirmation: (organisationId: string, participantId: string, kind: ConfirmationDocumentKind) =>
    apiClient.request(requestAdminConfirmationPdfEndpoint, {
      organisationId,
      params: { participantId, kind },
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
  requestGuardianConfirmation: (registrationId: string, participantId: string, kind: ConfirmationDocumentKind) =>
    apiClient.request(requestGuardianConfirmationPdfEndpoint, {
      params: { registrationId, participantId, kind },
    }),
  getGuardianJob: (registrationId: string, jobId: string, signal?: AbortSignal) =>
    apiClient.request(getGuardianPdfJobEndpoint, {
      params: { registrationId, jobId },
      signal,
    }),
};
