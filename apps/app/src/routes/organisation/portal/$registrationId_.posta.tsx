import { createFileRoute } from '@tanstack/react-router';

import { CampLettersPage, portalParticipantSearchSchema } from '@/features/portal';

export const Route = createFileRoute('/organisation/portal/$registrationId_/posta')({
  validateSearch: portalParticipantSearchSchema,
  component: function PortalCampLettersRoute() {
    return <CampLettersPage registrationId={Route.useParams().registrationId} participantId={Route.useSearch().dite} />;
  },
});
