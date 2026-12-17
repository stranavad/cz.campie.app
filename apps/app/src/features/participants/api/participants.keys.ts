// An Organisation's Registrations and the Turnus tools sit under one key per Organisation; the lists are in
// core/participant-list.
export const participantsKeys = {
  all: ['participants'] as const,
  organisation: (organisationId: string) => [...participantsKeys.all, organisationId] as const,
  detail: (organisationId: string, registrationId: string) =>
    [...participantsKeys.organisation(organisationId), 'registration', registrationId] as const,
  editPreviewScope: (organisationId: string, registrationId: string) =>
    [...participantsKeys.detail(organisationId, registrationId), 'edit-preview'] as const,
  addParticipantPreviewScope: (organisationId: string, registrationId: string) =>
    [...participantsKeys.detail(organisationId, registrationId), 'add-participant-preview'] as const,
  history: (organisationId: string, registrationId: string) =>
    [...participantsKeys.detail(organisationId, registrationId), 'history'] as const,
  turnusConfirmations: (organisationId: string, turnusId: string) =>
    [...participantsKeys.organisation(organisationId), 'turnus-confirmations', turnusId] as const,
  newRegistrationPriceScope: (organisationId: string, campId: string) =>
    [...participantsKeys.organisation(organisationId), 'new-registration-price', campId] as const,
};
