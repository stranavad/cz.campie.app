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

// One Registration in the portal: leads with the action checklist before camp, or switches into Camp-time
// mode between Turnus startDate and endDate with pre-camp setup cards tucked neatly below.
export function RegistrationCard({ registration, now }: RegistrationCardProps) {
  const { t } = useTranslation('portal');
  const campTime = campTimeProgressOf(registration, now);

  if (campTime !== null) {
    return (
      <article className="flex flex-col gap-4">
        <RegistrationSummary registration={registration} />
        <CampTimeCard registration={registration} day={campTime.day} totalDays={campTime.totalDays} />
        <section className="flex flex-col gap-4 border-t border-border-subtle pt-4">
          <h3 className="px-1 font-sans text-sm font-semibold tracking-normal text-muted-foreground">
            {t('campTime.setupSection')}
          </h3>
          <ChecklistCard registrationId={registration.id} />
          <GeneratedDocumentsCard registration={registration} />
          <ConfirmationsCard registration={registration} />
          <PaymentCard registration={registration} />
          <InvoiceRequestCard registration={registration} />
          <RegistrationLinks registration={registration} />
        </section>
      </article>
    );
  }

  return (
    <article className="flex flex-col gap-4">
      <RegistrationSummary registration={registration} />
      <PreCampLettersCard registration={registration} now={now} />
      <SharedHealthIncidentsCard registration={registration} />
      <ChecklistCard registrationId={registration.id} />
      <GeneratedDocumentsCard registration={registration} />
      <ConfirmationsCard registration={registration} />
      <PaymentCard registration={registration} />
      <InvoiceRequestCard registration={registration} />
      <RegistrationLinks registration={registration} />
    </article>
  );
}
