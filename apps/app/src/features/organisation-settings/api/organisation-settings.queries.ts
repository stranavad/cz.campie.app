import { skipToken, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  AuditLogQuery,
  CreateApiKeyBody,
  CreateWebhookBody,
  GrantSupportAccessBody,
  ListWebhookDeliveriesQuery,
  OrganisationSettings,
  PaymentGatewaySettings,
  SetPaymentGatewayKeysBody,
  StartOrganisationFullExportBody,
  TestWebhookBody,
  UpdateApiKeyBody,
  UpdateWebhookBody,
} from '@repo/schema/organisations';

import { accountKeys } from '@/core/account';
import { organisationSettingsKeys } from '@/core/organisation-settings';
import { setupProgressKeys } from '@/core/setup-progress';
import { organisationSettingsService } from '@/features/organisation-settings/api/organisation-settings.service';

export {
  organisationSettingsQueryOptions,
  useOrganisationSettingsQuery,
  useUpdateOrganisationSettingsMutation,
} from '@/core/organisation-settings';

// Every change answers with the settings as they now are; the account shows the display name too.
function useSettingsMutation<Variables>(
  organisationId: string,
  mutationFn: (variables: Variables) => Promise<OrganisationSettings>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async (settings) => {
      queryClient.setQueryData(organisationSettingsKeys.detail(organisationId), settings);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: accountKeys.all }),
        queryClient.invalidateQueries({ queryKey: setupProgressKeys.organisation(organisationId) }),
      ]);
    },
  });
}

export const useSetOrganisationLogoMutation = (organisationId: string) =>
  useSettingsMutation(organisationId, (file: File) => organisationSettingsService.setLogo(organisationId, file));

export const useRemoveOrganisationLogoMutation = (organisationId: string) =>
  useSettingsMutation<void>(organisationId, () => organisationSettingsService.removeLogo(organisationId));

export const useRequireTotpMutation = (organisationId: string) =>
  useSettingsMutation(organisationId, (required: boolean) =>
    organisationSettingsService.requireTotp(organisationId, required),
  );

// Owners only, like the settings themselves.
export const useMembersQuery = (organisationId: string, enabled: boolean) =>
  useQuery({
    queryKey: organisationSettingsKeys.members(organisationId),
    queryFn: ({ signal }) => organisationSettingsService.members(organisationId, signal),
    enabled,
  });

export const usePaymentGatewayQuery = (organisationId: string) =>
  useQuery({
    queryKey: organisationSettingsKeys.paymentGateway(organisationId),
    queryFn: ({ signal }) => organisationSettingsService.paymentGateway(organisationId, signal),
  });

function usePaymentGatewayMutation<Variables>(
  organisationId: string,
  mutationFn: (variables: Variables) => Promise<PaymentGatewaySettings>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (settings) =>
      queryClient.setQueryData(organisationSettingsKeys.paymentGateway(organisationId), settings),
  });
}

export const useSetPaymentGatewayKeysMutation = (organisationId: string) =>
  usePaymentGatewayMutation(organisationId, (body: SetPaymentGatewayKeysBody) =>
    organisationSettingsService.setPaymentGatewayKeys(organisationId, body),
  );

export const useRemovePaymentGatewayKeysMutation = (organisationId: string) =>
  usePaymentGatewayMutation<void>(organisationId, () =>
    organisationSettingsService.removePaymentGatewayKeys(organisationId),
  );

export const useTestPaymentGatewayConnectionMutation = (organisationId: string) =>
  useMutation({
    mutationFn: () => organisationSettingsService.testPaymentGatewayConnection(organisationId),
  });

export const useCreatePaymentGatewayTestPaymentMutation = (organisationId: string) =>
  useMutation({
    mutationFn: () => organisationSettingsService.createPaymentGatewayTestPayment(organisationId),
  });

export const useSupportGrantsQuery = (organisationId: string) =>
  useQuery({
    queryKey: organisationSettingsKeys.supportAccess(organisationId),
    queryFn: ({ signal }) => organisationSettingsService.supportGrants(organisationId, signal),
  });

export const useSupportAccessMutations = (organisationId: string) => {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: organisationSettingsKeys.supportAccess(organisationId) });

  return {
    grant: useMutation({
      mutationFn: (body: GrantSupportAccessBody) => organisationSettingsService.grantSupport(organisationId, body),
      onSuccess: refresh,
    }),
    revoke: useMutation({
      mutationFn: (grantId: string) => organisationSettingsService.revokeSupport(organisationId, grantId),
      onSuccess: refresh,
    }),
  };
};

// The log a page at a time, each page asking for the one after its last entry.
export const useAuditLogQuery = (organisationId: string, filters: Omit<AuditLogQuery, 'after'>, enabled: boolean) =>
  useInfiniteQuery({
    queryKey: [...organisationSettingsKeys.detail(organisationId), 'audit-log', filters],
    queryFn: ({ signal, pageParam }) =>
      organisationSettingsService.auditLog(
        organisationId,
        { ...filters, ...(pageParam === null ? {} : { after: pageParam }) },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next,
    enabled,
  });

const FULL_EXPORT_POLLS = 180;

export const useFullExportsQuery = (organisationId: string) =>
  useQuery({
    queryKey: organisationSettingsKeys.fullExports(organisationId),
    queryFn: ({ signal }) => organisationSettingsService.listFullExports(organisationId, signal),
    enabled: organisationId !== '',
  });

export const useStartFullExportMutation = (organisationId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: StartOrganisationFullExportBody) =>
      organisationSettingsService.startFullExport(organisationId, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: organisationSettingsKeys.fullExports(organisationId) });
    },
  });
};

export const useFullExportQuery = (organisationId: string, exportId: string | null) => {
  const queryKey = organisationSettingsKeys.fullExport(organisationId, exportId ?? '');
  const polls = useQueryClient().getQueryState(queryKey)?.dataUpdateCount ?? 0;
  const query = useQuery({
    queryKey,
    queryFn:
      exportId === null || organisationId === ''
        ? skipToken
        : ({ signal }) => organisationSettingsService.getFullExport(organisationId, exportId, signal),
    staleTime: 0,
    refetchInterval: ({ state }) => {
      if (state.status === 'error' || state.data?.status === 'expired' || state.data?.status === 'failed') {
        return false;
      }

      if (state.data?.status === 'ready') {
        return 4 * 60_000;
      }

      return state.dataUpdateCount < FULL_EXPORT_POLLS ? 2000 : false;
    },
  });

  return { ...query, gaveUp: query.data?.status === 'pending' && polls >= FULL_EXPORT_POLLS };
};

export const useApiKeysQuery = (organisationId: string) =>
  useQuery({
    queryKey: organisationSettingsKeys.apiKeys(organisationId),
    queryFn: ({ signal }) => organisationSettingsService.listApiKeys(organisationId, signal),
    enabled: organisationId !== '',
  });

export const useApiKeyMutations = (organisationId: string) => {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: organisationSettingsKeys.apiKeys(organisationId) });

  return {
    create: useMutation({
      mutationFn: (body: CreateApiKeyBody) => organisationSettingsService.createApiKey(organisationId, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ apiKeyId, body }: { apiKeyId: string; body: UpdateApiKeyBody }) =>
        organisationSettingsService.updateApiKey(organisationId, apiKeyId, body),
      onSuccess: refresh,
    }),
    revoke: useMutation({
      mutationFn: (apiKeyId: string) => organisationSettingsService.revokeApiKey(organisationId, apiKeyId),
      onSuccess: refresh,
    }),
  };
};

export const useWebhooksQuery = (organisationId: string, enabled = true) =>
  useQuery({
    queryKey: organisationSettingsKeys.webhooks(organisationId),
    queryFn: ({ signal }) => organisationSettingsService.listWebhooks(organisationId, signal),
    enabled: enabled && organisationId !== '',
  });

export const useWebhookDeliveriesQuery = (
  organisationId: string,
  webhookId: string | null,
  filters: Pick<ListWebhookDeliveriesQuery, 'status' | 'eventType'>,
  enabled: boolean,
) =>
  useInfiniteQuery({
    queryKey: organisationSettingsKeys.webhookDeliveries(organisationId, webhookId ?? '', {
      status: filters.status,
      eventType: filters.eventType,
    }),
    queryFn: ({ signal, pageParam }) =>
      organisationSettingsService.listWebhookDeliveries(
        organisationId,
        webhookId ?? '',
        {
          ...filters,
          limit: 25,
          ...(pageParam === null ? {} : { cursor: pageParam }),
        },
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: enabled && organisationId !== '' && webhookId !== null,
  });

export const useWebhookMutations = (organisationId: string) => {
  const queryClient = useQueryClient();
  const refreshWebhooks = () =>
    queryClient.invalidateQueries({ queryKey: organisationSettingsKeys.webhooks(organisationId) });
  const refreshDeliveries = (webhookId: string) =>
    queryClient.invalidateQueries({
      queryKey: organisationSettingsKeys.webhookDeliveriesBase(organisationId, webhookId),
    });

  return {
    create: useMutation({
      mutationFn: (body: CreateWebhookBody) => organisationSettingsService.createWebhook(organisationId, body),
      onSuccess: refreshWebhooks,
    }),
    update: useMutation({
      mutationFn: ({ webhookId, body }: { webhookId: string; body: UpdateWebhookBody }) =>
        organisationSettingsService.updateWebhook(organisationId, webhookId, body),
      onSuccess: refreshWebhooks,
    }),
    toggle: useMutation({
      mutationFn: ({ webhookId, enabled }: { webhookId: string; enabled: boolean }) =>
        organisationSettingsService.updateWebhook(organisationId, webhookId, { enabled }),
      onSuccess: refreshWebhooks,
    }),
    remove: useMutation({
      mutationFn: (webhookId: string) => organisationSettingsService.deleteWebhook(organisationId, webhookId),
      onSuccess: refreshWebhooks,
    }),
    rotateSecret: useMutation({
      mutationFn: (webhookId: string) => organisationSettingsService.rotateWebhookSecret(organisationId, webhookId),
      onSuccess: refreshWebhooks,
    }),
    revokePreviousSecret: useMutation({
      mutationFn: (webhookId: string) =>
        organisationSettingsService.revokeWebhookPreviousSecret(organisationId, webhookId),
      onSuccess: refreshWebhooks,
    }),
    test: useMutation({
      mutationFn: ({ webhookId, body }: { webhookId: string; body: TestWebhookBody }) =>
        organisationSettingsService.testWebhook(organisationId, webhookId, body),
      onSuccess: async (_result, { webhookId }) => {
        await Promise.all([refreshWebhooks(), refreshDeliveries(webhookId)]);
      },
    }),
    redeliver: useMutation({
      mutationFn: ({ webhookId, deliveryId }: { webhookId: string; deliveryId: string }) =>
        organisationSettingsService.redeliverWebhook(organisationId, webhookId, deliveryId),
      onSuccess: async (_result, { webhookId }) => {
        await Promise.all([refreshWebhooks(), refreshDeliveries(webhookId)]);
      },
    }),
  };
};
