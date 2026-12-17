import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

type PortalColumnProps = ComponentProps<'section'>;

// The portal's responsive container: full width on phones, expanding up to max-w-6xl on desktop so screens
// can arrange master-detail and two-column workspaces; narrow flows (login, confirm email) override with max-w-md.
export function PortalColumn({ children, className, ...props }: PortalColumnProps) {
  return (
    <section className={cn('mx-auto flex w-full max-w-6xl flex-col gap-4 pt-2 pb-12', className)} {...props}>
      {children}
    </section>
  );
}
