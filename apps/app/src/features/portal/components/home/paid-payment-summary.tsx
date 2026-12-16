import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';

import { PriceBreakdownBody } from '@/features/portal/components/home/price-breakdown-body';

interface PaidPaymentSummaryProps {
  registration: GuardianRegistration;
  summary: string;
}

// A paid-in-full Registration collapsed into one calm line with an expandable price and payment breakdown.
export function PaidPaymentSummary({ registration, summary }: PaidPaymentSummaryProps) {
  const { t } = useTranslation('portal');

  return (
    <details className="group overflow-hidden rounded-3xl border border-border bg-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground"
          >
            <CheckIcon className="size-4" strokeWidth={3} />
          </span>
          <span className="truncate font-semibold tabular-nums">{summary}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-muted-foreground">
          <span className="hidden sm:inline">{t('breakdown')}</span>
          <span className="sm:hidden">{t('breakdownShort')}</span>
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 text-subtle-foreground transition-transform group-open:rotate-180"
          />
        </span>
      </summary>
      <div className="border-t border-border-subtle px-5 pt-2 pb-5">
        <PriceBreakdownBody registration={registration} />
      </div>
    </details>
  );
}
