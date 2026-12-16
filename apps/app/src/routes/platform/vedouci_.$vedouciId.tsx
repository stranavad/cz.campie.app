import { createFileRoute } from '@tanstack/react-router';

import { VedouciDetailPage } from '@/features/vedouci';

export const Route = createFileRoute('/platform/vedouci_/$vedouciId')({
  component: function VedouciDetailRoute() {
    return <VedouciDetailPage vedouciId={Route.useParams().vedouciId} />;
  },
});
