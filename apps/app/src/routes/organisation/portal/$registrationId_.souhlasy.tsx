import { createFileRoute } from '@tanstack/react-router';

import { ConsentsPage, portalParticipantSearchSchema } from '@/features/portal';

export const Route = createFileRoute('/organisation/portal/$registrationId_/souhlasy')({
  validateSearch: portalParticipantSearchSchema,
  component: function PortalConsentsRoute() {
    return <ConsentsPage registrationId={Route.useParams().registrationId} participantId={Route.useSearch().dite} />;
  },
});
