import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

interface PageSkeletonProps {
  children: ReactNode;
  label?: string;
  className?: string;
}

// Accessible skeleton container for page-level loading states: announces loading to screen readers while
// skeleton blocks reserve layout height.
export function PageSkeleton({ children, label, className }: PageSkeletonProps) {
  const { t } = useTranslation();

  return (
    <output aria-busy="true" className={cn('flex flex-col gap-5', className)}>
      <span className="sr-only">{label ?? t('loading')}</span>
      {children}
    </output>
  );
}
