import { useMutation, useQueryClient } from '@tanstack/react-query';

import { transitionAccountSession } from '@/core/account';
import { loginService } from '@/features/login/api/login.service';

// Clears any prior session's cached queries and loads the signed-in account before the mutation settles.
export const useLogInMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: loginService.logIn,
    onSuccess: () => transitionAccountSession(queryClient),
  });
};
