import {
  carryoverVedouciVypisEndpoint,
  createVedouciEndpoint,
  deleteVedouciDocumentEndpoint,
  deleteVedouciEndpoint,
  deleteVedouciVypisScanEndpoint,
  getVedouciDocumentLinkEndpoint,
  getVedouciEndpoint,
  getVedouciExportEndpoint,
  getVedouciVypisScanLinkEndpoint,
  listVedouciEndpoint,
  renameVedouciDocumentEndpoint,
  setVedouciTurnusyEndpoint,
  startVedouciExportEndpoint,
  updateVedouciEndpoint,
  updateVedouciVypisEndpoint,
  uploadVedouciDocumentEndpoint,
  uploadVedouciVypisScanEndpoint,
  type CarryoverVedouciVypisBody,
  type CreateVedouciBody,
  type RenameVedouciDocumentBody,
  type SetVedouciTurnusyBody,
  type StartVedouciExportBody,
  type UpdateVedouciBody,
  type UpdateVedouciVypisBody,
} from '@repo/schema/vedouci';

import { apiClient } from '@/lib/api';

export const vedouciService = {
  list(organisationId: string, campId: string, turnusId?: string, signal?: AbortSignal) {
    return apiClient.request(listVedouciEndpoint, {
      organisationId,
      params: { campId },
      query: turnusId === undefined ? {} : { turnusId },
      signal,
    });
  },

  get(organisationId: string, vedouciId: string, signal?: AbortSignal) {
    return apiClient.request(getVedouciEndpoint, {
      organisationId,
      params: { vedouciId },
      signal,
    });
  },

  create(organisationId: string, campId: string, body: CreateVedouciBody) {
    return apiClient.request(createVedouciEndpoint, {
      organisationId,
      params: { campId },
      body,
    });
  },

  update(organisationId: string, vedouciId: string, body: UpdateVedouciBody) {
    return apiClient.request(updateVedouciEndpoint, {
      organisationId,
      params: { vedouciId },
      body,
    });
  },

  remove(organisationId: string, vedouciId: string) {
    return apiClient.request(deleteVedouciEndpoint, {
      organisationId,
      params: { vedouciId },
    });
  },

  setTurnusy(organisationId: string, vedouciId: string, body: SetVedouciTurnusyBody) {
    return apiClient.request(setVedouciTurnusyEndpoint, {
      organisationId,
      params: { vedouciId },
      body,
    });
  },

  updateVypis(organisationId: string, vedouciId: string, turnusId: string, body: UpdateVedouciVypisBody) {
    return apiClient.request(updateVedouciVypisEndpoint, {
      organisationId,
      params: { vedouciId, turnusId },
      body,
    });
  },

  uploadVypisScan(organisationId: string, vedouciId: string, turnusId: string, file: File) {
    return apiClient.request(uploadVedouciVypisScanEndpoint, {
      organisationId,
      params: { vedouciId, turnusId },
      file,
    });
  },

  getVypisScanLink(organisationId: string, vedouciId: string, turnusId: string) {
    return apiClient.request(getVedouciVypisScanLinkEndpoint, {
      organisationId,
      params: { vedouciId, turnusId },
    });
  },

  deleteVypisScan(organisationId: string, vedouciId: string, turnusId: string) {
    return apiClient.request(deleteVedouciVypisScanEndpoint, {
      organisationId,
      params: { vedouciId, turnusId },
    });
  },

  carryoverVypis(organisationId: string, vedouciId: string, turnusId: string, body: CarryoverVedouciVypisBody) {
    return apiClient.request(carryoverVedouciVypisEndpoint, {
      organisationId,
      params: { vedouciId, turnusId },
      body,
    });
  },

  uploadDocument(organisationId: string, vedouciId: string, file: File) {
    return apiClient.request(uploadVedouciDocumentEndpoint, {
      organisationId,
      params: { vedouciId },
      file,
    });
  },

  renameDocument(organisationId: string, vedouciId: string, documentId: string, body: RenameVedouciDocumentBody) {
    return apiClient.request(renameVedouciDocumentEndpoint, {
      organisationId,
      params: { vedouciId, documentId },
      body,
    });
  },

  getDocumentLink(organisationId: string, vedouciId: string, documentId: string) {
    return apiClient.request(getVedouciDocumentLinkEndpoint, {
      organisationId,
      params: { vedouciId, documentId },
    });
  },

  removeDocument(organisationId: string, vedouciId: string, documentId: string) {
    return apiClient.request(deleteVedouciDocumentEndpoint, {
      organisationId,
      params: { vedouciId, documentId },
    });
  },

  startExport(organisationId: string, campId: string, body: StartVedouciExportBody) {
    return apiClient.request(startVedouciExportEndpoint, {
      organisationId,
      params: { campId },
      body,
    });
  },

  getExport(organisationId: string, exportId: string, signal?: AbortSignal) {
    return apiClient.request(getVedouciExportEndpoint, {
      organisationId,
      params: { exportId },
      signal,
    });
  },
};
