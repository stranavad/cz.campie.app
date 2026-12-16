import { createFileRoute } from '@tanstack/react-router';

import { DocumentsPage, portalParticipantSearchSchema } from '@/features/portal';

export const Route = createFileRoute('/organisation/portal/$registrationId_/dokumenty')({
  validateSearch: portalParticipantSearchSchema,
  component: function PortalDocumentsRoute() {
    return <DocumentsPage registrationId={Route.useParams().registrationId} participantId={Route.useSearch().dite} />;
  },
});
