import {
  listTurnusMessagesEndpoint,
  previewTurnusMessageEndpoint,
  sendTestTurnusMessageEndpoint,
  sendTurnusMessageEndpoint,
  type PreviewTurnusMessageBody,
  type SendTurnusMessageBody,
  type TestTurnusMessageBody,
} from '@repo/schema/emails';

import { apiClient } from '@/lib/api';

export const turnusMessagesService = {
  list: (organisationId: string, turnusId: string, signal?: AbortSignal) =>
    apiClient.request(listTurnusMessagesEndpoint, { organisationId, params: { turnusId }, signal }),
  preview: (organisationId: string, turnusId: string, body: PreviewTurnusMessageBody, signal?: AbortSignal) =>
    apiClient.request(previewTurnusMessageEndpoint, { organisationId, params: { turnusId }, body, signal }),
  sendTest: (organisationId: string, turnusId: string, body: TestTurnusMessageBody) =>
    apiClient.request(sendTestTurnusMessageEndpoint, { organisationId, params: { turnusId }, body }),
  send: (organisationId: string, turnusId: string, body: SendTurnusMessageBody) =>
    apiClient.request(sendTurnusMessageEndpoint, { organisationId, params: { turnusId }, body }),
};
