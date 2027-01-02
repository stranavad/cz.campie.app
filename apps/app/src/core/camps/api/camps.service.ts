import {
  completeSetupWizardEndpoint,
  createTurnusEndpoint,
  getCampBrandingEndpoint,
  getCampEndpoint,
  getCampPhotoEndpoint,
  getPrivacyNoticeEndpoint,
  getRegistrationFormEndpoint,
  previewCampEndpoint,
  publishRegistrationFormEndpoint,
  removeCampPhotoEndpoint,
  saveRegistrationFormDraftEndpoint,
  setCampPhotoEndpoint,
  updateCampBrandingEndpoint,
  updateCampEndpoint,
  updateTurnusEndpoint,
  uploadDeclarationFileEndpoint,
  type SaveRegistrationFormDraftBody,
  type TurnusBody,
  type UpdateCampBody,
  type UpdateCampBrandingBody,
} from '@repo/schema/camps';
import {
  listCampEmailTextsEndpoint,
  previewCampEmailTextEndpoint,
  sendTestCampEmailEndpoint,
  type CampEmailDraftBody,
  type EmailType,
} from '@repo/schema/emails';

import { apiClient } from '@/lib/api';

export const coreCampsService = {
  get: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(getCampEndpoint, { organisationId, params: { campId }, signal }),
  update: (organisationId: string, campId: string, body: UpdateCampBody) =>
    apiClient.request(updateCampEndpoint, { organisationId, params: { campId }, body }),
  completeSetupWizard: (organisationId: string, campId: string) =>
    apiClient.request(completeSetupWizardEndpoint, { organisationId, params: { campId } }),
  getBranding: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(getCampBrandingEndpoint, { organisationId, params: { campId }, signal }),
  updateBranding: (organisationId: string, campId: string, body: UpdateCampBrandingBody) =>
    apiClient.request(updateCampBrandingEndpoint, { organisationId, params: { campId }, body }),
  getPhoto: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(getCampPhotoEndpoint, { organisationId, params: { campId }, signal }),
  setPhoto: (organisationId: string, campId: string, file: File) =>
    apiClient.request(setCampPhotoEndpoint, { organisationId, params: { campId }, file }),
  removePhoto: (organisationId: string, campId: string) =>
    apiClient.request(removeCampPhotoEndpoint, { organisationId, params: { campId } }),
  createTurnus: (organisationId: string, campId: string, body: TurnusBody) =>
    apiClient.request(createTurnusEndpoint, { organisationId, params: { campId }, body }),
  updateTurnus: (organisationId: string, turnusId: string, body: TurnusBody) =>
    apiClient.request(updateTurnusEndpoint, { organisationId, params: { turnusId }, body }),
  getRegistrationForm: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(getRegistrationFormEndpoint, { organisationId, params: { campId }, signal }),
  getPrivacyNotice: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(getPrivacyNoticeEndpoint, { organisationId, params: { campId }, signal }),
  saveRegistrationFormDraft: (organisationId: string, campId: string, body: SaveRegistrationFormDraftBody) =>
    apiClient.request(saveRegistrationFormDraftEndpoint, { organisationId, params: { campId }, body }),
  publishRegistrationForm: (organisationId: string, campId: string) =>
    apiClient.request(publishRegistrationFormEndpoint, { organisationId, params: { campId } }),
  uploadDeclarationFile: (organisationId: string, campId: string, file: File) =>
    apiClient.request(uploadDeclarationFileEndpoint, { organisationId, params: { campId }, file }),
  preview: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(previewCampEndpoint, { organisationId, params: { campId }, signal }),
  listEmailTexts: (organisationId: string, campId: string, signal?: AbortSignal) =>
    apiClient.request(listCampEmailTextsEndpoint, { organisationId, params: { campId }, signal }),
  previewEmailText: (organisationId: string, campId: string, type: EmailType, body: CampEmailDraftBody) =>
    apiClient.request(previewCampEmailTextEndpoint, { organisationId, params: { campId, type }, body }),
  sendTestEmail: (organisationId: string, campId: string, type: EmailType, body: CampEmailDraftBody) =>
    apiClient.request(sendTestCampEmailEndpoint, { organisationId, params: { campId, type }, body }),
};
