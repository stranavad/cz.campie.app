import { createFileRoute } from '@tanstack/react-router';

import { TurnusMessagesPage } from '@/features/turnus-messages';

export const Route = createFileRoute('/platform/zpravy')({
  component: TurnusMessagesPage,
});
