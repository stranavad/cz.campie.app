export const INSURER_AND_GP_KEYS = ['insurer', 'insurerOther', 'gpName', 'gpPhone'] as const;

export const ALERTS_AND_ALLERGIES_KEYS = [
  'cave',
  'hasEpipen',
  'allergiesFood',
  'allergiesInsect',
  'allergiesMedication',
  'allergiesOther',
  'dietRestrictions',
] as const;

export const HEALTH_AND_NOTES_KEYS = [
  'chronicConditions',
  'psychologicalNotes',
  'swimmer',
  'bedwetting',
  'additionalInfo',
] as const;

export const SIBLING_COPY_KEYS = INSURER_AND_GP_KEYS;

export const HEALTH_ATTACHMENT_FILE_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
export const HEALTH_ATTACHMENT_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

export const DRAFT_STORAGE_PREFIX = 'campie:health-record-draft:';

export const KNOWN_HEALTH_FAILURE_CODES = [
  'health_record_guardian_only',
  'health_record_locked',
  'health_record_conflict',
  'health_record_invalid',
  'health_record_attachments_disabled',
  'health_record_attachments_limit',
  'file_missing',
  'file_too_large',
  'file_type_not_allowed',
  'requests_throttled',
] as const;

export type KnownHealthFailureCode = (typeof KNOWN_HEALTH_FAILURE_CODES)[number];
