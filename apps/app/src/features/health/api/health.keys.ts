export const healthKeys = {
  all: ['health'] as const,
  turnusList: (organisationId: string, turnusId: string) =>
    [...healthKeys.all, organisationId, 'turnus', turnusId] as const,
  participantDetail: (organisationId: string, participantId: string) =>
    [...healthKeys.all, organisationId, 'participant', participantId] as const,
  turnusLogScope: (organisationId: string, turnusId: string) =>
    [...healthKeys.all, organisationId, 'log', turnusId] as const,
  turnusLog: (
    organisationId: string,
    turnusId: string,
    options: { participantId?: string; includeCancelled?: boolean },
  ) =>
    [
      ...healthKeys.turnusLogScope(organisationId, turnusId),
      options.participantId ?? 'all',
      options.includeCancelled === true ? 'with-cancelled' : 'active',
    ] as const,
  incidentRevisions: (organisationId: string, incidentId: string) =>
    [...healthKeys.all, organisationId, 'incident-revisions', incidentId] as const,
};
