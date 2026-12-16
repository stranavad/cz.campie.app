import { createFileRoute } from '@tanstack/react-router';

import { PrintoutsPage } from '@/features/printouts';

export const Route = createFileRoute('/platform/tisk')({
  component: PrintoutsPage,
});
