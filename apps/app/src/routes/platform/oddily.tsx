import { createFileRoute } from '@tanstack/react-router';

import { OddilyPage } from '@/features/oddily';

export const Route = createFileRoute('/platform/oddily')({
  staticData: { wideMain: true },
  component: OddilyPage,
});
