import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { EMAIL_VERIFICATION_ERROR_CODES, type EmailVerificationErrorCode } from '@repo/schema/admins';

import { accountKeys, useAccountQuery, useCurrentMembership } from '@/core/account';
import { useVerifyEmailMutation } from '@/features/email-verification/api/email-verification.queries';
import { HttpError } from '@/lib/api';

function hasActiveAccount(queryClient: QueryClient): boolean {
  const state = queryClient.getQueryState(accountKeys.all);

  if (state?.data === undefined) {
    return false;
  }

  return !(state.error instanceof HttpError && state.error.status === 401);
}

export function useEmailVerificationPage(token: string) {
  const verify = useVerifyEmailMutation();
  const account = useAccountQuery();
  const { isSignedOut } = useCurrentMembership();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isSignedIn = account.data !== undefined && !isSignedOut;
  const code = verify.error instanceof HttpError ? verify.error.code : undefined;
  const failure: EmailVerificationErrorCode | 'unexpected' | null = verify.isError
    ? (EMAIL_VERIFICATION_ERROR_CODES.find((known) => known === code) ?? 'unexpected')
    : null;

  return {
    confirm: () =>
      verify.mutate(
        { token },
        {
          onSuccess: () => {
            if (hasActiveAccount(queryClient)) {
              void navigate({ to: '/platform', replace: true });
            }
          },
        },
      ),
    // Signed-in admins return straight to the dashboard; a signed-out browser still sees the confirmation.
    isDone: verify.isSuccess && !isSignedIn,
    isPending: verify.isPending || (verify.isSuccess && isSignedIn),
    failure,
  };
}
