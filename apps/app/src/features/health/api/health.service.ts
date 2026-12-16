import {
  approveDocumentEndpoint,
  downloadDocumentUploadEndpoint,
  markDocumentOnPaperEndpoint,
  returnDocumentEndpoint,
  uploadDocumentOnBehalfEndpoint,
  type ChildRequirementParams,
  type ReturnDocumentBody,
} from '@repo/schema/documents';
import {
  cancelHealthIncidentEndpoint,
  cancelParticipantTickEndpoint,
  correctHealthIncidentEndpoint,
  createHealthIncidentEndpoint,
  createParticipantTickEndpoint,
  getAdminParticipantHealthRecordEndpoint,
  listHealthIncidentRevisionsEndpoint,
  listTurnusHealthLogEndpoint,
  listTurnusHealthRecordsEndpoint,
  markHealthRecordOnPaperEndpoint,
  removeAdminHealthRecordAttachmentEndpoint,
  reopenHealthRecordEndpoint,
  saveAdminHealthRecordEndpoint,
  uploadAdminHealthRecordAttachmentEndpoint,
  type CancelHealthLogEntryBody,
  type CorrectHealthIncidentBody,
  type CreateHealthIncidentBody,
  type CreateParticipantTickBody,
  type MarkHealthRecordOnPaperBody,
  type ReopenHealthRecordBody,
  type SaveAdminHealthRecordBody,
  type UploadHealthRecordAttachmentBody,
} from '@repo/schema/health';
import { requestTickDepartureSlipPrintoutEndpoint } from '@repo/schema/printouts';

import { apiClient } from '@/lib/api';

export const healthService = {
  turnusList: (organisationId: string, turnusId: string, signal?: AbortSignal) =>
    apiClient.request(listTurnusHealthRecordsEndpoint, { organisationId, params: { turnusId }, signal }),
  participantDetail: (organisationId: string, participantId: string, signal?: AbortSignal) =>
    apiClient.request(getAdminParticipantHealthRecordEndpoint, { organisationId, params: { participantId }, signal }),
  saveHealthRecord: (organisationId: string, participantId: string, body: SaveAdminHealthRecordBody) =>
    apiClient.request(saveAdminHealthRecordEndpoint, { organisationId, params: { participantId }, body }),
  markOnPaper: (organisationId: string, participantId: string, body: MarkHealthRecordOnPaperBody = {}) =>
    apiClient.request(markHealthRecordOnPaperEndpoint, { organisationId, params: { participantId }, body }),
  reopenHealthRecord: (organisationId: string, participantId: string, body: ReopenHealthRecordBody = {}) =>
    apiClient.request(reopenHealthRecordEndpoint, { organisationId, params: { participantId }, body }),
  uploadAttachment: (
    organisationId: string,
    participantId: string,
    file: File,
    body: UploadHealthRecordAttachmentBody = {},
  ) =>
    apiClient.request(uploadAdminHealthRecordAttachmentEndpoint, {
      organisationId,
      params: { participantId },
      file,
      body,
    }),
  removeAttachment: (organisationId: string, participantId: string, attachmentId: string) =>
    apiClient.request(removeAdminHealthRecordAttachmentEndpoint, {
      organisationId,
      params: { participantId, attachmentId },
    }),
  downloadHealthDocument: (organisationId: string, uploadId: string) =>
    apiClient.request(downloadDocumentUploadEndpoint, { organisationId, params: { uploadId } }),
  approveHealthDocument: (organisationId: string, uploadId: string) =>
    apiClient.request(approveDocumentEndpoint, { organisationId, params: { uploadId } }),
  returnHealthDocument: (organisationId: string, uploadId: string, body: ReturnDocumentBody) =>
    apiClient.request(returnDocumentEndpoint, { organisationId, params: { uploadId }, body }),
  markHealthDocumentOnPaper: (organisationId: string, params: ChildRequirementParams) =>
    apiClient.request(markDocumentOnPaperEndpoint, { organisationId, params }),
  uploadHealthDocumentOnBehalf: (organisationId: string, params: ChildRequirementParams, file: File) =>
    apiClient.request(uploadDocumentOnBehalfEndpoint, { organisationId, params, file }),
  turnusHealthLog: (
    organisationId: string,
    turnusId: string,
    options: { participantId?: string; includeCancelled?: boolean },
    signal?: AbortSignal,
  ) =>
    apiClient.request(listTurnusHealthLogEndpoint, {
      organisationId,
      params: { turnusId },
      query: {
        ...(options.participantId === undefined ? {} : { participantId: options.participantId }),
        ...(options.includeCancelled === true ? { includeCancelled: 'true' as const } : {}),
      },
      signal,
    }),
  incidentRevisions: (organisationId: string, incidentId: string, signal?: AbortSignal) =>
    apiClient.request(listHealthIncidentRevisionsEndpoint, { organisationId, params: { incidentId }, signal }),
  createHealthIncident: (organisationId: string, turnusId: string, body: CreateHealthIncidentBody) =>
    apiClient.request(createHealthIncidentEndpoint, { organisationId, params: { turnusId }, body }),
  correctHealthIncident: (organisationId: string, incidentId: string, body: CorrectHealthIncidentBody) =>
    apiClient.request(correctHealthIncidentEndpoint, { organisationId, params: { incidentId }, body }),
  cancelHealthIncident: (organisationId: string, incidentId: string, body: CancelHealthLogEntryBody) =>
    apiClient.request(cancelHealthIncidentEndpoint, { organisationId, params: { incidentId }, body }),
  createParticipantTick: (organisationId: string, turnusId: string, body: CreateParticipantTickBody) =>
    apiClient.request(createParticipantTickEndpoint, { organisationId, params: { turnusId }, body }),
  cancelParticipantTick: (organisationId: string, tickId: string, body: CancelHealthLogEntryBody) =>
    apiClient.request(cancelParticipantTickEndpoint, { organisationId, params: { tickId }, body }),
  requestTickDepartureSlip: (organisationId: string, participantId: string) =>
    apiClient.request(requestTickDepartureSlipPrintoutEndpoint, { organisationId, params: { participantId } }),
};
