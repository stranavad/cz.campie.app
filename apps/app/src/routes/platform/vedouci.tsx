import { createFileRoute } from '@tanstack/react-router';

import { VedouciPage } from '@/features/vedouci';

export const Route = createFileRoute('/platform/vedouci')({
  component: VedouciPage,
});
