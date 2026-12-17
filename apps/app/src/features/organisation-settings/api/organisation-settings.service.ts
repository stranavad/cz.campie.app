import { listMembersEndpoint } from '@repo/schema/admins';
import {
  createApiKeyEndpoint,
  createPaymentGatewayTestPaymentEndpoint,
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  getOrganisationFullExportEndpoint,
  getPaymentGatewaySettingsEndpoint,
  grantSupportAccessEndpoint,
  listApiKeysEndpoint,
  listAuditLogEndpoint,
  listOrganisationFullExportsEndpoint,
  listSupportGrantsEndpoint,
  listWebhookDeliveriesEndpoint,
  listWebhooksEndpoint,
  redeliverWebhookEndpoint,
  removeOrganisationLogoEndpoint,
  removePaymentGatewayKeysEndpoint,
  requireTotpEndpoint,
  revokeApiKeyEndpoint,
  revokeSupportAccessEndpoint,
  revokeWebhookPreviousSecretEndpoint,
  rotateWebhookSecretEndpoint,
  setOrganisationLogoEndpoint,
  setPaymentGatewayKeysEndpoint,
  startOrganisationFullExportEndpoint,
  testPaymentGatewayConnectionEndpoint,
  testWebhookEndpoint,
  updateApiKeyEndpoint,
  updateWebhookEndpoint,
  type AuditLogQuery,
  type CreateApiKeyBody,
  type CreateWebhookBody,
  type GrantSupportAccessBody,
  type ListWebhookDeliveriesQuery,
  type SetPaymentGatewayKeysBody,
  type StartOrganisationFullExportBody,
  type TestWebhookBody,
  type UpdateApiKeyBody,
  type UpdateWebhookBody,
} from '@repo/schema/organisations';

import { apiClient } from '@/lib/api';

export const organisationSettingsService = {
  setLogo: (organisationId: string, file: File) =>
    apiClient.request(setOrganisationLogoEndpoint, { organisationId, file }),
  requireTotp: (organisationId: string, required: boolean) =>
    apiClient.request(requireTotpEndpoint, { organisationId, body: { required } }),
  removeLogo: (organisationId: string) => apiClient.request(removeOrganisationLogoEndpoint, { organisationId }),
  members: (organisationId: string, signal?: AbortSignal) =>
    apiClient.request(listMembersEndpoint, { organisationId, signal }),
  paymentGateway: (organisationId: string, signal?: AbortSignal) =>
    apiClient.request(getPaymentGatewaySettingsEndpoint, { organisationId, signal }),
  setPaymentGatewayKeys: (organisationId: string, body: SetPaymentGatewayKeysBody) =>
    apiClient.request(setPaymentGatewayKeysEndpoint, { organisationId, body }),
  removePaymentGatewayKeys: (organisationId: string) =>
    apiClient.request(removePaymentGatewayKeysEndpoint, { organisationId }),
  testPaymentGatewayConnection: (organisationId: string) =>
    apiClient.request(testPaymentGatewayConnectionEndpoint, { organisationId }),
  createPaymentGatewayTestPayment: (organisationId: string) =>
    apiClient.request(createPaymentGatewayTestPaymentEndpoint, { organisationId }),
  supportGrants: (organisationId: string, signal?: AbortSignal) =>
    apiClient.request(listSupportGrantsEndpoint, { organisationId, signal }),
  grantSupport: (organisationId: string, body: GrantSupportAccessBody) =>
    apiClient.request(grantSupportAccessEndpoint, { organisationId, body }),
  revokeSupport: (organisationId: string, grantId: string) =>
    apiClient.request(revokeSupportAccessEndpoint, { organisationId, params: { grantId } }),
  auditLog: (organisationId: string, query: AuditLogQuery, signal?: AbortSignal) =>
    apiClient.request(listAuditLogEndpoint, { organisationId, query, signal }),
  listFullExports: (organisationId: string, signal?: AbortSignal) =>
    apiClient.request(listOrganisationFullExportsEndpoint, { organisationId, signal }),
  startFullExport: (organisationId: string, body: StartOrganisationFullExportBody) =>
    apiClient.request(startOrganisationFullExportEndpoint, { organisationId, body }),
  getFullExport: (organisationId: string, exportId: string, signal?: AbortSignal) =>
    apiClient.request(getOrganisationFullExportEndpoint, { organisationId, params: { exportId }, signal }),
  listApiKeys: (organisationId: string, signal?: AbortSignal) =>
    apiClient.request(listApiKeysEndpoint, { organisationId, signal }),
  createApiKey: (organisationId: string, body: CreateApiKeyBody) =>
    apiClient.request(createApiKeyEndpoint, { organisationId, body }),
  updateApiKey: (organisationId: string, apiKeyId: string, body: UpdateApiKeyBody) =>
    apiClient.request(updateApiKeyEndpoint, { organisationId, params: { apiKeyId }, body }),
  revokeApiKey: (organisationId: string, apiKeyId: string) =>
    apiClient.request(revokeApiKeyEndpoint, { organisationId, params: { apiKeyId } }),
  listWebhooks: (organisationId: string, signal?: AbortSignal) =>
    apiClient.request(listWebhooksEndpoint, { organisationId, signal }),
  createWebhook: (organisationId: string, body: CreateWebhookBody) =>
    apiClient.request(createWebhookEndpoint, { organisationId, body }),
  updateWebhook: (organisationId: string, webhookId: string, body: UpdateWebhookBody) =>
    apiClient.request(updateWebhookEndpoint, { organisationId, params: { webhookId }, body }),
  deleteWebhook: (organisationId: string, webhookId: string) =>
    apiClient.request(deleteWebhookEndpoint, { organisationId, params: { webhookId } }),
  rotateWebhookSecret: (organisationId: string, webhookId: string) =>
    apiClient.request(rotateWebhookSecretEndpoint, { organisationId, params: { webhookId } }),
  revokeWebhookPreviousSecret: (organisationId: string, webhookId: string) =>
    apiClient.request(revokeWebhookPreviousSecretEndpoint, { organisationId, params: { webhookId } }),
  listWebhookDeliveries: (
    organisationId: string,
    webhookId: string,
    query: Partial<ListWebhookDeliveriesQuery>,
    signal?: AbortSignal,
  ) => apiClient.request(listWebhookDeliveriesEndpoint, { organisationId, params: { webhookId }, query, signal }),
  testWebhook: (organisationId: string, webhookId: string, body: TestWebhookBody) =>
    apiClient.request(testWebhookEndpoint, { organisationId, params: { webhookId }, body }),
  redeliverWebhook: (organisationId: string, webhookId: string, deliveryId: string) =>
    apiClient.request(redeliverWebhookEndpoint, { organisationId, params: { webhookId, deliveryId } }),
};
