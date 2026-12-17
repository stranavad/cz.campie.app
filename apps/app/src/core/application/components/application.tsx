import { QueryClientProvider } from '@tanstack/react-query';
import { Outlet } from '@tanstack/react-router';

import { Toaster } from '@/components/ui/toaster';
import { queryClient } from '@/core/application/query-client';
import { UnsavedProvider } from '@/core/unsaved';

export function Application() {
  return (
    <QueryClientProvider client={queryClient}>
      <UnsavedProvider>
        <Outlet />
        <Toaster />
      </UnsavedProvider>
    </QueryClientProvider>
  );
}
