import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { HealthWorkspacePage } from '@/features/health';

export const Route = createFileRoute('/platform/zdravotnik')({
  validateSearch: z.object({
    participant: z.uuid().optional().catch(undefined),
    turnus: z.uuid().optional().catch(undefined),
  }),
  component: function HealthWorkspaceRoute() {
    const { participant, turnus } = Route.useSearch();

    return <HealthWorkspacePage initialParticipantId={participant} initialTurnusId={turnus} />;
  },
});
