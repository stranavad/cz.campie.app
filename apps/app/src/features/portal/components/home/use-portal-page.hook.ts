import { partitionPortalRegistrations } from '@repo/schema/portal';
import { vocativeOf } from '@repo/schema/shared';

import { useGuardianRegistrationsQuery } from '@/features/portal/api/portal.queries';
import { HttpError } from '@/lib/api';

// The portal's home: the guardian's active and archived Registrations and whom to greet.
export function usePortalPage() {
  const portal = useGuardianRegistrationsQuery();
  // Derives `now` from the query's fetch timestamp so day progress and Camp-time mode refresh on refocus.
  const now = new Date(portal.dataUpdatedAt);
  const firstName = portal.data?.guardian?.firstName;
  const { active, archived } = partitionPortalRegistrations(portal.data?.registrations ?? [], now);

  return {
    portal,
    now,
    active,
    archived,
    isSignedOut: portal.error instanceof HttpError && portal.error.status === 401,
    // Addresses the guardian by first name, as Czech does; an access email has none.
    greetingName: firstName === undefined ? null : vocativeOf(firstName),
  };
}
