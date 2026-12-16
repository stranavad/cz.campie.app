import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface PortalColumnProps {
  children: ReactNode;
  className?: string;
}

// The portal's single centred column: full width on phones, breathing cleanly up to max-w-3xl on desktop.
export function PortalColumn({ children, className }: PortalColumnProps) {
  return (
    <section className={cn('mx-auto flex w-full max-w-3xl flex-col gap-4 pt-2 pb-12', className)}>{children}</section>
  );
}
