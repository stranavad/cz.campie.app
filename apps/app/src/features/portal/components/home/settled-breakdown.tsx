import { ChevronDownIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';

import { PriceBreakdownBody } from '@/features/portal/components/home/price-breakdown-body';

interface SettledBreakdownProps {
  registration: GuardianRegistration;
}

// A cancelled Registration with zero total and prior payments (e.g. paid and refunded): calm expandable
// breakdown without a "Zaplaceno" confirmation tick.
export function SettledBreakdown({ registration }: SettledBreakdownProps) {
  const { t } = useTranslation('portal');

  return (
    <details className="group overflow-hidden rounded-3xl border border-border bg-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
        <span>{t('breakdown')}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 text-subtle-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="border-t border-border-subtle px-5 pt-2 pb-5">
        <PriceBreakdownBody registration={registration} />
      </div>
    </details>
  );
}
