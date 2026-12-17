import { ArchiveIcon, ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';

import { InvoiceRequestCard } from '@/features/portal/components/home/invoice-request-card';
import { PaymentCard } from '@/features/portal/components/home/payment-card';
import { RegistrationLinks } from '@/features/portal/components/home/registration-links';
import { RegistrationSummary } from '@/features/portal/components/home/registration-summary';

interface ArchivedRegistrationsProps {
  registrations: readonly GuardianRegistration[];
}

// Completed past-season Registrations collapsed into one accordion so active Turnusy stay prominent.
// Cards mount lazily when opened and omit the pre-camp checklist.
export function ArchivedRegistrations({ registrations }: ArchivedRegistrationsProps) {
  const { t } = useTranslation('portal');
  const [isOpen, setOpen] = useState(false);

  if (registrations.length === 0) {
    return null;
  }

  return (
    <details className="group" open={isOpen} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-3xl border border-border bg-card px-5 py-3.5 transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-center gap-2.5">
          <ArchiveIcon aria-hidden="true" className="size-4.5 shrink-0 text-subtle-foreground" />
          <span className="truncate font-display text-base font-bold">{t('archive.title')}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
          <span>{t('archive.count', { count: registrations.length })}</span>
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4.5 text-subtle-foreground transition-transform group-open:rotate-180"
          />
        </span>
      </summary>
      {isOpen ? (
        <div className="flex flex-col gap-8 pt-6">
          {registrations.map((registration) => (
            <article key={registration.id} className="flex flex-col gap-4">
              <RegistrationSummary registration={registration} />
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-6">
                <div className="flex min-w-0 flex-col gap-4">
                  <PaymentCard registration={registration} />
                  {registration.invoiceRequest !== null || registration.invoiceFiles.length > 0 ? (
                    <InvoiceRequestCard registration={registration} />
                  ) : null}
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <RegistrationLinks registration={registration} />
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </details>
  );
}
