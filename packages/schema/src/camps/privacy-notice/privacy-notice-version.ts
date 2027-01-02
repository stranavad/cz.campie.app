// The versions of the platform's own text informing guardians how their data are processed (GDPR, art. 13).
// A published form keeps the one its Organisation confirmed, so a changed text gets a new version here.
export const PRIVACY_NOTICE_VERSIONS = ['0.1'] as const;

export type PrivacyNoticeVersion = (typeof PRIVACY_NOTICE_VERSIONS)[number];

export const CURRENT_PRIVACY_NOTICE_VERSION: PrivacyNoticeVersion = '0.1';

// Versions with places a lawyer has yet to fill in. Production never offers them.
const DRAFT_VERSIONS: ReadonlySet<PrivacyNoticeVersion> = new Set(['0.1']);

/**
 * Tell whether a version of the notice is a working draft no real guardian may be shown.
 * @param version the notice's version
 */
export function isDraftPrivacyNotice(version: PrivacyNoticeVersion): boolean {
  return DRAFT_VERSIONS.has(version);
}
