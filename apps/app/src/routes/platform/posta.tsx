import { createFileRoute } from '@tanstack/react-router';

import { CampLettersAdminPage } from '@/features/camp-letters';

export const Route = createFileRoute('/platform/posta')({
  component: CampLettersAdminPage,
});
