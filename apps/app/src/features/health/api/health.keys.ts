export const healthKeys = {
  all: ['health'] as const,
  turnusList: (organisationId: string, turnusId: string) =>
    [...healthKeys.all, organisationId, 'turnus', turnusId] as const,
  participantDetail: (organisationId: string, participantId: string) =>
    [...healthKeys.all, organisationId, 'participant', participantId] as const,
};
