import '@/lib/i18n';
import '@/index.css';

import { createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { config } from '@/config';
import { NotFoundPage } from '@/core/application';
import { host, hostRewrite } from '@/core/host';
import { followSystemTheme } from '@/lib/theme';
import { routeTree } from '@/routeTree.gen';

const router = createRouter({
  routeTree,
  rewrite: hostRewrite(host.mode),
  defaultNotFoundComponent: NotFoundPage,
  // Preloads lazy route JS chunks on link hover/focus/touch; routes carry no API loaders so audited reads never prefetch.
  defaultPreload: 'intent',
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }

  interface StaticDataRouteOption {
    wideMain?: boolean;
  }
}

document.title = config.productName;
followSystemTheme();

const root = document.getElementById('root');

if (root) {
  createRoot(root).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
