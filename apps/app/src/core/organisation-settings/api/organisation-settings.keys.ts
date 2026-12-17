// An Organisation's settings sit under one key, per Organisation.
export const organisationSettingsKeys = {
  all: ['organisation-settings'] as const,
  detail: (organisationId: string) => [...organisationSettingsKeys.all, organisationId] as const,
  supportAccess: (organisationId: string) =>
    [...organisationSettingsKeys.detail(organisationId), 'support-access'] as const,
  // Who of the team still logs in without a TOTP code, beside the switch that requires it.
  members: (organisationId: string) => [...organisationSettingsKeys.detail(organisationId), 'members'] as const,
  paymentGateway: (organisationId: string) =>
    [...organisationSettingsKeys.detail(organisationId), 'payment-gateway'] as const,
  fullExports: (organisationId: string) =>
    [...organisationSettingsKeys.detail(organisationId), 'full-exports'] as const,
  fullExport: (organisationId: string, exportId: string) =>
    [...organisationSettingsKeys.detail(organisationId), 'full-export', exportId] as const,
  apiKeys: (organisationId: string) => [...organisationSettingsKeys.detail(organisationId), 'api-keys'] as const,
  webhooks: (organisationId: string) => [...organisationSettingsKeys.detail(organisationId), 'webhooks'] as const,
  webhookDeliveriesBase: (organisationId: string, webhookId: string) =>
    [...organisationSettingsKeys.detail(organisationId), 'webhooks', webhookId, 'deliveries'] as const,
  webhookDeliveries: (organisationId: string, webhookId: string, filters: Record<string, string | undefined>) =>
    [...organisationSettingsKeys.webhookDeliveriesBase(organisationId, webhookId), filters] as const,
};
