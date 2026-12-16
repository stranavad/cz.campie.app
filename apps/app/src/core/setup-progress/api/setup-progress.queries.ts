import { useQuery } from '@tanstack/react-query';

import { setupProgressKeys } from '@/core/setup-progress/api/setup-progress.keys';
import { setupProgressService } from '@/core/setup-progress/api/setup-progress.service';

// Camp settings read. Fetched again whenever the overview or wizard opens, so a step done elsewhere shows on return.
export const useSetupProgressQuery = (organisationId: string, enabled = true) =>
  useQuery({
    queryKey: setupProgressKeys.organisation(organisationId),
    queryFn: ({ signal }) => setupProgressService.get(organisationId, signal),
    enabled: enabled && organisationId !== '',
  });
