import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { SetupWizardPage } from '@/features/setup-wizard';

export const Route = createFileRoute('/platform/pruvodce')({
  validateSearch: z.object({
    tabor: z.uuid().optional().catch(undefined),
    krok: z.number().int().min(1).max(5).optional().catch(undefined),
  }),
  component: function SetupWizardRoute() {
    const { tabor, krok } = Route.useSearch();

    return <SetupWizardPage campId={tabor} step={krok} />;
  },
});
