import {
  getOrganisationSettingsEndpoint,
  updateOrganisationSettingsEndpoint,
  type UpdateOrganisationSettingsBody,
} from '@repo/schema/organisations';

import { apiClient } from '@/lib/api';

export const coreOrganisationSettingsService = {
  get: (organisationId: string, signal?: AbortSignal) =>
    apiClient.request(getOrganisationSettingsEndpoint, { organisationId, signal }),
  update: (organisationId: string, body: UpdateOrganisationSettingsBody) =>
    apiClient.request(updateOrganisationSettingsEndpoint, { organisationId, body }),
};
