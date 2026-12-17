import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface BackHeaderProps {
  // The back link, rendered by the caller (a router Link with this class), so it stays typed.
  back: (className: string) => ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  // The title is the screen's main heading (an h1), unless the screen has its own below.
  isHeading?: boolean;
  className?: string;
}

const backClassName =
  'flex size-11 shrink-0 items-center justify-center rounded-full border border-control bg-card text-foreground transition-colors hover:bg-muted [&>svg]:size-5';

// The top of a guardian's inner screen: compact bar on phones, stepping up to a display heading on tablet/desktop.
export function BackHeader({ back, title, subtitle, isHeading = false, className }: BackHeaderProps) {
  const Title = isHeading ? 'h1' : 'span';

  return (
    <div className={cn('flex items-center gap-2.5 py-2.5 sm:gap-3.5 sm:py-3.5', className)}>
      {back(backClassName)}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
        <Title
          className={cn(
            'truncate leading-tight',
            isHeading
              ? 'font-sans text-[15px] font-bold tracking-normal sm:font-display sm:text-2xl sm:font-extrabold sm:tracking-[-0.02em]'
              : 'font-sans text-[15px] font-bold tracking-normal',
          )}
        >
          {title}
        </Title>
        {subtitle === undefined ? null : (
          <span className="truncate text-[13px] text-muted-foreground sm:text-sm">{subtitle}</span>
        )}
      </div>
    </div>
  );
}
