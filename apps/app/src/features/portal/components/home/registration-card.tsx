import { useTranslation } from 'react-i18next';

import { campTimeProgressOf, type GuardianRegistration } from '@repo/schema/portal';

import { PreCampLettersCard } from '@/features/portal/components/home/camp-time-camp-letters';
import { CampTimeCard } from '@/features/portal/components/home/camp-time-card';
import { ChecklistCard } from '@/features/portal/components/home/checklist-card';
import { ConfirmationsCard } from '@/features/portal/components/home/confirmations-card';
import { GeneratedDocumentsCard } from '@/features/portal/components/home/generated-documents-card';
import { InvoiceRequestCard } from '@/features/portal/components/home/invoice-request-card';
import { PaymentCard } from '@/features/portal/components/home/payment-card';
import { RegistrationLinks } from '@/features/portal/components/home/registration-links';
import { RegistrationSummary } from '@/features/portal/components/home/registration-summary';
import { SharedHealthIncidentsCard } from '@/features/portal/components/home/shared-health-incidents';

interface RegistrationCardProps {
  registration: GuardianRegistration;
  now: Date;
}

// One Registration in the portal: mobile-first single column expanding into a two-column workspace on
// desktop (action/status stream on the left, payment and quick links in a sticky rail on the right).
export function RegistrationCard({ registration, now }: RegistrationCardProps) {
  const { t } = useTranslation('portal');
  const campTime = campTimeProgressOf(registration, now);
  const hasMainModules =
    campTime !== null ||
    registration.camp.consents ||
    registration.camp.documents ||
    registration.camp.healthRecord ||
    registration.camp.generatedDocuments ||
    registration.camp.registrationConfirmationEnabled ||
    registration.camp.campLetters ||
    registration.camp.campHealthLog;

  if (!hasMainModules) {
    return (
      <article className="flex flex-col gap-4 lg:gap-5">
        <RegistrationSummary registration={registration} />
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,25rem)]">
          <div className="flex min-w-0 flex-col gap-4">
            <ChecklistCard registrationId={registration.id} />
            <PaymentCard registration={registration} />
            <InvoiceRequestCard registration={registration} />
          </div>
          <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
            <RegistrationLinks registration={registration} />
          </aside>
        </div>
      </article>
    );
  }

  return (
    <article className="flex flex-col gap-4 lg:gap-5">
      <RegistrationSummary registration={registration} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,25rem)]">
        <div className="flex min-w-0 flex-col gap-4">
          {campTime !== null ? (
            <>
              <CampTimeCard registration={registration} day={campTime.day} totalDays={campTime.totalDays} />
              <section className="flex flex-col gap-4 border-t border-border-subtle pt-4">
                <h3 className="px-1 font-sans text-sm font-semibold tracking-normal text-muted-foreground">
                  {t('campTime.setupSection')}
                </h3>
                <ChecklistCard registrationId={registration.id} />
                <GeneratedDocumentsCard registration={registration} />
                <ConfirmationsCard registration={registration} />
              </section>
            </>
          ) : (
            <>
              <PreCampLettersCard registration={registration} now={now} />
              <SharedHealthIncidentsCard registration={registration} />
              <ChecklistCard registrationId={registration.id} />
              <GeneratedDocumentsCard registration={registration} />
              <ConfirmationsCard registration={registration} />
            </>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
          <PaymentCard registration={registration} />
          <InvoiceRequestCard registration={registration} />
          <RegistrationLinks registration={registration} />
        </aside>
      </div>
    </article>
  );
}
