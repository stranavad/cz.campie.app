import { membershipAllows, useCurrentMembership } from '@/core/account';
import { useSelectedTurnus } from '@/core/selected-turnus';
import { useTurnusPrintoutsQuery } from '@/features/printouts/api/printouts.queries';

export function usePrintoutsPage() {
  const { isSignedOut, isLoading: isMembershipLoading, membership } = useCurrentMembership();
  const { turnusId, turnusy, isPending: isTurnusPending } = useSelectedTurnus();

  const organisationId = membership?.organisation.id ?? '';
  const canReadRegistrations = membershipAllows(membership, 'registrations', 'read');
  const canReadOddily = membershipAllows(membership, 'oddily', 'read');
  const canReadHealth = membershipAllows(membership, 'health', 'read');
  const canReadVedouci = membershipAllows(membership, 'vedouci', 'read');
  const canAccess = canReadRegistrations || canReadOddily || canReadHealth || canReadVedouci;
  const selectedTurnus = turnusy.find((item) => item.id === turnusId);
  const printoutsQuery = useTurnusPrintoutsQuery(organisationId, turnusId, canAccess);

  return {
    isSignedOut,
    isLoading: isMembershipLoading || isTurnusPending,
    canAccess,
    organisationId,
    turnusId,
    selectedTurnus,
    printoutsQuery,
  };
}
