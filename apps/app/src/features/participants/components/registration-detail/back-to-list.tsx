import { Link } from '@tanstack/react-router';
import { ChevronLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { buttonVariants } from '@/components/ui/button';

interface BackToListProps {
  turnus?: string;
}

// The way back to the list, naming the Turnus when it is known.
export function BackToList({ turnus }: BackToListProps) {
  const { t } = useTranslation('participants');

  return (
    <Link to="/platform/prihlasky" className={buttonVariants({ variant: 'back' })}>
      <ChevronLeftIcon aria-hidden="true" className="size-4" />
      {turnus === undefined ? t('title') : t('detail.back', { turnus })}
    </Link>
  );
}
