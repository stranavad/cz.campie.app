import { vocativeOf } from '@repo/schema/shared';

import { membershipAllows, useAccountQuery, useCurrentMembership } from '@/core/account';
import { useSelectedTurnus } from '@/core/selected-turnus';
import { useSetupProgressQuery } from '@/core/setup-progress';

const SPECIALIST_AREAS = ['health', 'oddily', 'vedouci'] as const;

export type SpecialistArea = (typeof SPECIALIST_AREAS)[number];

// The overview's frame: whose Organisation, which Turnus, and which panels this admin may see.
export function useAdminHome() {
  const { membership, ...state } = useCurrentMembership();
  const account = useAccountQuery();
  const { turnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();
  const canReadRegistrations = membershipAllows(membership, 'registrations', 'read');
  const canReadCamps = membershipAllows(membership, 'campSettings', 'read');
  const canWriteCamps = membershipAllows(membership, 'campSettings', 'write');
  const organisationId = membership?.organisation.id ?? '';
  const setupProgress = useSetupProgressQuery(organisationId, canReadCamps);
  const specialistAreas: readonly SpecialistArea[] = SPECIALIST_AREAS.filter((area) =>
    membershipAllows(membership, area, 'read'),
  );
  const selectedTurnus = turnusy.find(({ id }) => id === turnusId);
  const firstName = account.data?.firstName ?? null;

  return {
    ...state,
    organisationId,
    organisation: membership?.organisation,
    isOperator: account.data?.operator === true,
    // Addresses the admin by first name, as Czech does, once they gave one.
    greetingName: firstName === null ? null : vocativeOf(firstName),
    canWrite: membershipAllows(membership, 'registrations', 'write'),
    canReadRegistrations,
    // The Selected Turnus's financial and registration panels need Registrations read and a Turnus.
    turnus: canReadRegistrations ? selectedTurnus : undefined,
    selectedTurnus,
    isTurnusPending,
    specialistAreas,
    canReadCamps,
    canWriteCamps,
    showSetupGuide: canReadCamps && setupProgress.data !== undefined && setupProgress.data.wizardCompletedAt === null,
    isOwner: membership?.owner === true,
    hasNothingToShow: !canReadRegistrations && !canReadCamps && specialistAreas.length === 0,
  };
}
