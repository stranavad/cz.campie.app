import type { Account } from '@repo/schema/admins';

import { membershipAllows } from '@/core/account';

type Membership = Account['memberships'][number];

export interface TurnusFeatureFlags {
  readonly hasHealthFeatures: boolean;
  readonly hasOddily: boolean;
  readonly hasVedouci: boolean;
  readonly hasCampLetters: boolean;
}

// Single source of truth for Turnus-scoped navigation and shortcut visibility across the sidebar and home cards.
export function adminAreaAccess(membership: Membership | undefined, flags: TurnusFeatureFlags) {
  const canReadRegistrations = membershipAllows(membership, 'registrations', 'read');
  const canReadHealth = membershipAllows(membership, 'health', 'read');
  const canReadOddily = membershipAllows(membership, 'oddily', 'read');
  const canReadVedouci = membershipAllows(membership, 'vedouci', 'read');
  const canOpenHealth = canReadHealth && flags.hasHealthFeatures;
  const canOpenOddily = canReadOddily && flags.hasOddily;
  const canOpenVedouci = canReadVedouci && flags.hasVedouci;
  const canOpenCampLetters = canReadRegistrations && flags.hasCampLetters;
  const canOpenPrintouts = canReadRegistrations || canReadOddily || canReadHealth || canOpenVedouci;

  return {
    canReadRegistrations,
    canReadHealth,
    canReadOddily,
    canReadVedouci,
    canOpenHealth,
    canOpenOddily,
    canOpenVedouci,
    canOpenCampLetters,
    canOpenPrintouts,
  };
}
