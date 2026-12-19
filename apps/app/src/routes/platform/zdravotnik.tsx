import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { HealthWorkspacePage } from '@/features/health';

export const Route = createFileRoute('/platform/zdravotnik')({
  validateSearch: z.object({
    participant: z.uuid().optional().catch(undefined),
    turnus: z.uuid().optional().catch(undefined),
    tab: z.enum(['listy', 'denik']).optional().catch(undefined),
  }),
  component: function HealthWorkspaceRoute() {
    const { participant, turnus, tab } = Route.useSearch();
    const navigate = Route.useNavigate();

    return (
      <HealthWorkspacePage
        initialParticipantId={participant}
        initialTurnusId={turnus}
        initialTab={tab}
        onTabChange={(nextTab) => {
          void navigate({
            search: (previous) => ({
              ...previous,
              tab: nextTab,
              participant: nextTab === 'denik' ? undefined : previous.participant,
            }),
            replace: true,
          });
        }}
        onOpenParticipantRecord={(nextParticipantId) => {
          void navigate({
            search: (previous) => ({ ...previous, tab: 'listy', participant: nextParticipantId }),
            replace: true,
          });
        }}
      />
    );
  },
});
