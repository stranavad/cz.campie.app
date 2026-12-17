import { createFileRoute } from '@tanstack/react-router';

import { WebhooksPage } from '@/features/organisation-settings';

export const Route = createFileRoute('/platform/webhooky')({ component: WebhooksPage });
