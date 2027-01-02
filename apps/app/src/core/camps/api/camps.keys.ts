// Everything about an Organisation's Camps sits under one key, per Organisation.
export const campsKeys = {
  all: ['camps'] as const,
  organisation: (organisationId: string) => [...campsKeys.all, organisationId] as const,
  detail: (organisationId: string, campId: string) => [...campsKeys.organisation(organisationId), campId] as const,
  preview: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'preview'] as const,
  emailTexts: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'email-texts'] as const,
  registrationForm: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'registration-form'] as const,
  privacyNotice: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'privacy-notice'] as const,
  healthForm: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'health-form'] as const,
  discountCodes: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'discount-codes'] as const,
  branding: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'branding'] as const,
  photo: (organisationId: string, campId: string) => [...campsKeys.detail(organisationId, campId), 'photo'] as const,
  documentTypes: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'document-types'] as const,
  consents: (organisationId: string, campId: string) =>
    [...campsKeys.detail(organisationId, campId), 'consents'] as const,
  consent: (organisationId: string, campId: string, consentId: string) =>
    [...campsKeys.consents(organisationId, campId), consentId] as const,
  turnusCleanup: (organisationId: string, turnusId: string) =>
    [...campsKeys.organisation(organisationId), 'turnus-cleanup', turnusId] as const,
};
