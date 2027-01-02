import { createFileRoute } from '@tanstack/react-router';

import { PrivacyNoticePage } from '@/features/camp-pages';

export const Route = createFileRoute('/organisation/$campSlug/osobni-udaje')({
  component: function PrivacyNoticeRoute() {
    const { campSlug } = Route.useParams();

    return <PrivacyNoticePage campSlug={campSlug} />;
  },
});
