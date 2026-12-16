import { ChevronDownIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';

import { PriceBreakdownBody } from '@/features/portal/components/home/price-breakdown-body';

interface PriceBreakdownProps {
  registration: GuardianRegistration;
}

// The price line by line and every payment received, folded away until asked for.
export function PriceBreakdown({ registration }: PriceBreakdownProps) {
  const { t } = useTranslation('portal');

  return (
    <details className="group border-t border-border-subtle">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 pt-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {t('breakdown')}
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 text-subtle-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <PriceBreakdownBody registration={registration} />
    </details>
  );
}
