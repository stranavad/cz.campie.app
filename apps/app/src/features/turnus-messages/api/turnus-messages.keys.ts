import type { PreviewTurnusMessageBody } from '@repo/schema/emails';

export const turnusMessagesKeys = {
  all: ['turnus-messages'] as const,
  turnus: (organisationId: string, turnusId: string) => [...turnusMessagesKeys.all, organisationId, turnusId] as const,
  history: (organisationId: string, turnusId: string) =>
    [...turnusMessagesKeys.turnus(organisationId, turnusId), 'history'] as const,
  preview: (organisationId: string, turnusId: string, filter: PreviewTurnusMessageBody) =>
    [...turnusMessagesKeys.turnus(organisationId, turnusId), 'preview', filter] as const,
};
