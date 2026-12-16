import {
  createCampEndpoint,
  createDiscountCodeEndpoint,
  getRegistrationFormVersionEndpoint,
  getTurnusCleanupEndpoint,
  listDiscountCodesEndpoint,
  removeCampLogoEndpoint,
  removeDiscountCodeEndpoint,
  removeTurnusEndpoint,
  runTurnusCleanupEndpoint,
  saveRegistrationFormDraftEndpoint,
  setCampLogoEndpoint,
  updateDiscountCodeEndpoint,
  type CreateCampBody,
  type CreateDiscountCodeBody,
  type RunTurnusCleanupBody,
  type SaveRegistrationFormDraftBody,
  type UpdateDiscountCodeBody,
} from '@repo/schema/camps';
import {
  createConsentEndpoint,
  getConsentEndpoint,
  listConsentsEndpoint,
  publishConsentEndpoint,
  uploadConsentFileEndpoint,
  type ConsentContent,
} from '@repo/schema/consents';
import {
  createDocumentTypeEndpoint,
  listDocumentTypesEndpoint,
  removeDocumentTypeEndpoint,
  removeDocumentTypeFileEndpoint,
  setDocumentTypeFileEndpoint,
  updateDocumentTypeEndpoint,
  type DocumentTypeBody,
} from '@repo/schema/documents';
import {
  resetCampEmailTextEndpoint,
  saveCampEmailTextEndpoint,
  type CampEmailTextBody,
  type EmailType,
} from '@repo/schema/emails';
import {
  getHealthFormEndpoint,
  publishHealthFormEndpoint,
  saveHealthFormDraftEndpoint,
  type SaveHealthFormDraftBody,
} from '@repo/schema/health';

import { apiClient } from '@/lib/api';

export const campsService = {
  create: (organisationId: string, body: CreateCampBody) =>
    apiClient.request(createCampEndpoint, { organisationId, body }),
  setLogo: (organisationId: string, campId: string, file: File) =>
    apiClient.request(setCampLogoEndpoint, { organisationId, params: { campId }, file }),
  removeLogo: (organisationId: string, campId: string) =>
    apiClient.request(removeCampLogoEndpoint, { organisationId, params: { campId } }),
  listDiscountCodes: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(listDiscountCodesEndpoint, { organisationId, params: { campId }, signal }),
  createDiscountCode: (organisationId: string, campId: string, body: CreateDiscountCodeBody) =>
    apiClient.request(createDiscountCodeEndpoint, { organisationId, params: { campId }, body }),
  updateDiscountCode: (organisationId: string, discountCodeId: string, body: UpdateDiscountCodeBody) =>
    apiClient.request(updateDiscountCodeEndpoint, { organisationId, params: { discountCodeId }, body }),
  removeDiscountCode: (organisationId: string, discountCodeId: string) =>
    apiClient.request(removeDiscountCodeEndpoint, { organisationId, params: { discountCodeId } }),
  saveEmailText: (organisationId: string, campId: string, type: EmailType, body: CampEmailTextBody) =>
    apiClient.request(saveCampEmailTextEndpoint, { organisationId, params: { campId, type }, body }),
  resetEmailText: (organisationId: string, campId: string, type: EmailType) =>
    apiClient.request(resetCampEmailTextEndpoint, { organisationId, params: { campId, type } }),
  getRegistrationFormVersion: (organisationId: string, campId: string, version: number) =>
    apiClient.request(getRegistrationFormVersionEndpoint, {
      organisationId,
      params: { campId, version: String(version) },
    }),
  saveRegistrationFormDraft: (organisationId: string, campId: string, body: SaveRegistrationFormDraftBody) =>
    apiClient.request(saveRegistrationFormDraftEndpoint, { organisationId, params: { campId }, body }),
  removeTurnus: (organisationId: string, turnusId: string) =>
    apiClient.request(removeTurnusEndpoint, { organisationId, params: { turnusId } }),
  getTurnusCleanup: (organisationId: string, turnusId: string, signal?: AbortSignal) =>
    apiClient.request(getTurnusCleanupEndpoint, { organisationId, params: { turnusId }, signal }),
  runTurnusCleanup: (organisationId: string, turnusId: string, body: RunTurnusCleanupBody) =>
    apiClient.request(runTurnusCleanupEndpoint, { organisationId, params: { turnusId }, body }),
  consents: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(listConsentsEndpoint, { organisationId, params: { campId }, signal }),
  consent: (organisationId: string, campId: string, consentId: string, signal?: AbortSignal) =>
    apiClient.request(getConsentEndpoint, { organisationId, params: { campId, consentId }, signal }),
  createConsent: (organisationId: string, campId: string, body: ConsentContent) =>
    apiClient.request(createConsentEndpoint, { organisationId, params: { campId }, body }),
  publishConsent: (organisationId: string, campId: string, consentId: string, body: ConsentContent) =>
    apiClient.request(publishConsentEndpoint, { organisationId, params: { campId, consentId }, body }),
  uploadConsentFile: (organisationId: string, campId: string, file: File) =>
    apiClient.request(uploadConsentFileEndpoint, { organisationId, params: { campId }, file }),
  documentTypes: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(listDocumentTypesEndpoint, { organisationId, params: { campId }, signal }),
  createDocumentType: (organisationId: string, campId: string, body: DocumentTypeBody) =>
    apiClient.request(createDocumentTypeEndpoint, { organisationId, params: { campId }, body }),
  updateDocumentType: (organisationId: string, campId: string, documentTypeId: string, body: DocumentTypeBody) =>
    apiClient.request(updateDocumentTypeEndpoint, { organisationId, params: { campId, documentTypeId }, body }),
  removeDocumentType: (organisationId: string, campId: string, documentTypeId: string) =>
    apiClient.request(removeDocumentTypeEndpoint, { organisationId, params: { campId, documentTypeId } }),
  setDocumentTypeFile: (organisationId: string, campId: string, documentTypeId: string, file: File) =>
    apiClient.request(setDocumentTypeFileEndpoint, { organisationId, params: { campId, documentTypeId }, file }),
  removeDocumentTypeFile: (organisationId: string, campId: string, documentTypeId: string) =>
    apiClient.request(removeDocumentTypeFileEndpoint, { organisationId, params: { campId, documentTypeId } }),
  getHealthForm: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(getHealthFormEndpoint, { organisationId, params: { campId }, signal }),
  saveHealthFormDraft: (organisationId: string, campId: string, body: SaveHealthFormDraftBody) =>
    apiClient.request(saveHealthFormDraftEndpoint, { organisationId, params: { campId }, body }),
  publishHealthForm: (organisationId: string, campId: string) =>
    apiClient.request(publishHealthFormEndpoint, { organisationId, params: { campId } }),
};
