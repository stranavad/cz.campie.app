import { TURNUS_SCOPED_AREAS } from '@repo/schema/admins';

import { membershipAllows, useCurrentMembership } from '@/core/account';
import { useSelectedTurnusQuery, useSelectTurnusMutation } from '@/core/selected-turnus/api/selected-turnus.queries';

// The Turnus the admin looks at: the remembered one, else the newest. A viewing choice, not a state of the
// camp; available to any admin holding a Turnus-scoped read permission.
export function useSelectedTurnus() {
  const { membership } = useCurrentMembership();
  const organisationId = membership?.organisation.id ?? '';
  const canRead = TURNUS_SCOPED_AREAS.some((area) => membershipAllows(membership, area, 'read'));
  const selected = useSelectedTurnusQuery(organisationId, canRead);
  const select = useSelectTurnusMutation(organisationId);

  return {
    hasAccess: canRead,
    isPending: canRead && selected.isPending,
    // Failed with nothing to show; a failed refetch keeps the Turnusy it had.
    isError: canRead && selected.isError && selected.data === undefined,
    turnusy: selected.data?.turnusy ?? [],
    turnusId: selected.data?.turnusId ?? selected.data?.turnusy[0]?.id ?? null,
    hasHealthFeatures: selected.data?.hasHealthFeatures ?? false,
    hasOddily: selected.data?.hasOddily ?? false,
    hasVedouci: selected.data?.hasVedouci ?? false,
    hasCampLetters: selected.data?.hasCampLetters ?? false,
    selectTurnus: (turnusId: string) => select.mutate(turnusId),
  };
}
