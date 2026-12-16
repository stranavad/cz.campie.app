import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CampLetterQueue } from '@repo/schema/camp-letters';

import { campLettersKeys } from '@/features/camp-letters/api/camp-letters.keys';
import { campLettersAdminService } from '@/features/camp-letters/api/camp-letters.service';

export function useAdminTurnusCampLettersQuery(
  organisationId: string,
  turnusId: string | null,
  queue: CampLetterQueue,
  enabled: boolean,
) {
  return useQuery({
    queryKey: campLettersKeys.queue(organisationId, turnusId ?? '', queue),
    queryFn:
      enabled && organisationId !== '' && turnusId !== null
        ? ({ signal }) => campLettersAdminService.listForTurnus(organisationId, turnusId, queue, signal)
        : skipToken,
  });
}

export function useDeclineCampLetterMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, reason }: { readonly id: string; readonly reason: string | null }) =>
      campLettersAdminService.decline(organisationId, id, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campLettersKeys.all(organisationId, turnusId) }),
  });
}

export function useRestoreCampLetterMutation(organisationId: string, turnusId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => campLettersAdminService.restore(organisationId, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campLettersKeys.all(organisationId, turnusId) }),
  });
}
