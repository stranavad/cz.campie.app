import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { accountKeys } from '@/core/account/api/account.keys';
import { accountService } from '@/core/account/api/account.service';
import { clearAllHealthIncidentDrafts } from '@/lib/utils';

export const accountQueryOptions = () =>
  queryOptions({
    queryKey: accountKeys.all,
    queryFn: ({ signal }) => accountService.get(signal),
  });

// The signed-in admin's account; fails with a 401 HttpError without a session.
export const useAccountQuery = () => useQuery(accountQueryOptions());

// Clears cached Organisation/user data that must not outlive a login, signup, invitation acceptance or
// support-grant transition, while keeping active non-Organisation queries (such as the operator console)
// attached, then waits for the fresh account before the caller navigates.
export async function transitionAccountSession(
  queryClient: QueryClient,
  options?: { leftOrganisationId?: string; targetOrganisationId?: string },
): Promise<void> {
  clearAllHealthIncidentDrafts();
  const leftId = options?.leftOrganisationId;
  const targetId = options?.targetOrganisationId;

  if (leftId !== undefined) {
    await queryClient.cancelQueries({ predicate: (query) => query.queryKey.includes(leftId) });
  }

  queryClient.removeQueries({
    predicate: (query) => {
      if (query.queryKey[0] === accountKeys.all[0]) {
        return false;
      }

      if (leftId !== undefined && query.queryKey.includes(leftId)) {
        return !query.isActive();
      }

      if (targetId !== undefined && query.queryKey.includes(targetId)) {
        return true;
      }

      return !query.isActive();
    },
  });

  await queryClient.invalidateQueries({ queryKey: accountKeys.all });

  if (leftId !== undefined) {
    queryClient.removeQueries({ predicate: (query) => query.queryKey.includes(leftId) });
  }
}

// Drops every other cached answer so no Organisation data outlives the session in this tab, and resets the
// account query in place instead of removing it with clear(): removing an active query detaches mounted
// observers (PlatformShell, AdminNav) from the cache so they keep the old session until a full reload.
export const useLogOutMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: accountService.logOut,
    onSuccess: () => {
      clearAllHealthIncidentDrafts();
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== accountKeys.all[0] });
      void queryClient.resetQueries({ queryKey: accountKeys.all });
    },
  });
};

export const useRequestEmailVerificationMutation = () =>
  useMutation({ mutationFn: accountService.requestEmailVerification });

// Ends the Platform operator's visit to an Organisation under its support grant; the account then shows it
// left, and the admin pages fall back to the admin's own Organisation, if any.
export const useLeaveSupportMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: accountService.leaveSupport,
    onSuccess: (_data, organisationId) => transitionAccountSession(queryClient, { leftOrganisationId: organisationId }),
  });
};
