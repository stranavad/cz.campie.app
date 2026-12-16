import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { UpdateOrganisationSettingsBody } from '@repo/schema/organisations';

import { accountKeys } from '@/core/account';
import { organisationSettingsKeys } from '@/core/organisation-settings/api/organisation-settings.keys';
import { coreOrganisationSettingsService } from '@/core/organisation-settings/api/organisation-settings.service';
import { setupProgressKeys } from '@/core/setup-progress';

export const organisationSettingsQueryOptions = (organisationId: string) =>
  queryOptions({
    queryKey: organisationSettingsKeys.detail(organisationId),
    queryFn: ({ signal }) => coreOrganisationSettingsService.get(organisationId, signal),
  });

// Disabled until the admin is known to be an Owner of the Organisation, since anyone else is refused.
export const useOrganisationSettingsQuery = (organisationId: string, enabled: boolean) =>
  useQuery({ ...organisationSettingsQueryOptions(organisationId), enabled: enabled && organisationId !== '' });

export const useUpdateOrganisationSettingsMutation = (organisationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: UpdateOrganisationSettingsBody) => coreOrganisationSettingsService.update(organisationId, body),
    onSuccess: async (settings) => {
      queryClient.setQueryData(organisationSettingsKeys.detail(organisationId), settings);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: accountKeys.all }),
        queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
      ]);
    },
  });
};
