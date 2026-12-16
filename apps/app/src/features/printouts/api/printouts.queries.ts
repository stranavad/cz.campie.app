import { skipToken, useQuery } from '@tanstack/react-query';

import { printoutsKeys } from '@/features/printouts/api/printouts.keys';
import { printoutsService } from '@/features/printouts/api/printouts.service';

export function useTurnusPrintoutsQuery(organisationId: string, turnusId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: printoutsKeys.turnus(organisationId, turnusId ?? ''),
    queryFn:
      !enabled || organisationId === '' || turnusId === null
        ? skipToken
        : ({ signal }) => printoutsService.getForTurnus(organisationId, turnusId, signal),
  });
}
