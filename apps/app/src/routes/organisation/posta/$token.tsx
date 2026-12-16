import { createFileRoute } from '@tanstack/react-router';

import { ShareLinkCampLettersPage } from '@/features/portal';

export const Route = createFileRoute('/organisation/posta/$token')({
  component: function PublicCampLetterShareLinkRoute() {
    return <ShareLinkCampLettersPage token={Route.useParams().token} />;
  },
});
