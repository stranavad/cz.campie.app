import { createFileRoute } from '@tanstack/react-router';

import { HealthRecordPage, portalParticipantSearchSchema } from '@/features/portal';

export const Route = createFileRoute('/organisation/portal/$registrationId_/zdravotni-list')({
  validateSearch: portalParticipantSearchSchema,
  component: function PortalHealthRecordRoute() {
    return (
      <HealthRecordPage registrationId={Route.useParams().registrationId} participantId={Route.useSearch().dite} />
    );
  },
});
