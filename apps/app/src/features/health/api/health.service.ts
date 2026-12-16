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
  getAdminParticipantHealthRecordEndpoint,
  listTurnusHealthRecordsEndpoint,
  markHealthRecordOnPaperEndpoint,
  removeAdminHealthRecordAttachmentEndpoint,
  reopenHealthRecordEndpoint,
  saveAdminHealthRecordEndpoint,
  uploadAdminHealthRecordAttachmentEndpoint,
  type MarkHealthRecordOnPaperBody,
  type ReopenHealthRecordBody,
  type SaveAdminHealthRecordBody,
  type UploadHealthRecordAttachmentBody,
} from '@repo/schema/health';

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
};
