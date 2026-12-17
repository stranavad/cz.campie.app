import { FileCheck2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';
import { confirmationSharesOf } from '@repo/schema/pricing';
import { czechDate, czk } from '@repo/schema/shared';

import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GuardianConfirmationPdfButton } from '@/core/pdf-jobs';

interface ConfirmationsCardProps {
  registration: GuardianRegistration;
}

// Guardian portal "Potvrzení pro pojišťovnu a zaměstnavatele (FKSP)" section:
// - Self-service Potvrzení o přihlášení a platbě once the Guardian's own share is paid in full (when enabled on Camp)
// - Quiet info line pointing to the company invoice when 100% is invoiced to a company
// - Admin-issued Potvrzení o účasti once issued for the Participant
export function ConfirmationsCard({ registration }: ConfirmationsCardProps) {
  const { t } = useTranslation('portal');
  const registered = registration.participants.filter(({ status }) => status === 'registered');

  if (registered.length === 0) {
    return null;
  }

  const shares = confirmationSharesOf({
    participants: registration.participants,
    lines: registration.priceLines,
    adjustments: registration.adjustments,
    invoiced: registration.invoiceRequest?.amount ?? null,
  });
  const guardianPaid = registration.payment.phase === 'settled';
  const hasCompanyInvoice = registration.invoiceRequest !== null && registration.invoiceRequest.amount > 0;

  const entries = registered
    .map((participant) => {
      const share = shares.get(participant.position) ?? 0;
      const registrationState = !registration.camp.registrationConfirmationEnabled
        ? 'hidden'
        : share === 0 && hasCompanyInvoice
          ? 'full_invoice'
          : share > 0 && guardianPaid
            ? 'ready'
            : share > 0
              ? 'unpaid'
              : 'hidden';

      return {
        participant,
        share,
        registrationState,
        attendance: participant.attendanceConfirmation,
      };
    })
    .filter(({ registrationState, attendance }) => registrationState !== 'hidden' || attendance !== null);

  if (entries.length === 0) {
    return null;
  }

  return (
    <Card className="gap-4 px-5 py-5">
      <CardHeader className="p-0">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <FileCheck2Icon aria-hidden="true" className="size-4.5 text-brand-text" />
            <CardTitle>{t('confirmations.title')}</CardTitle>
          </div>
          <CardDescription>{t('confirmations.description')}</CardDescription>
        </div>
      </CardHeader>
      <div className={entries.length > 1 ? 'grid grid-cols-1 gap-3 md:grid-cols-2' : 'flex flex-col gap-3'}>
        {entries.map(({ participant, share, registrationState, attendance }) => (
          <div
            key={participant.id}
            className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-muted/30 p-3.5"
          >
            {registered.length > 1 ? (
              <span className="text-sm font-semibold">
                {t('participant', { first: participant.firstName, last: participant.lastName })}
              </span>
            ) : null}

            {registrationState === 'ready' ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col">
                  <span className="text-sm font-medium">{t('confirmations.registrationTitle')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('confirmations.registrationShare', { amount: czk(share) })}
                  </span>
                </div>
                <GuardianConfirmationPdfButton
                  registrationId={registration.id}
                  participantId={participant.id}
                  kind="registration_confirmation"
                />
              </div>
            ) : null}

            {registrationState === 'unpaid' ? (
              <p className="text-xs text-muted-foreground">{t('confirmations.registrationUnpaid')}</p>
            ) : null}

            {registrationState === 'full_invoice' ? (
              <p className="text-xs text-muted-foreground">{t('confirmations.registrationFullInvoice')}</p>
            ) : null}

            {attendance !== null ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 first:border-t-0 first:pt-0">
                <div className="flex flex-col">
                  <span className="text-sm font-medium">{t('confirmations.attendanceTitle')}</span>
                  <span className="text-xs text-muted-foreground">
                    {attendance.amountCzk === null
                      ? t('confirmations.attendanceSummaryWithoutAmount', {
                          from: czechDate(attendance.fromDate),
                          to: czechDate(attendance.toDate),
                        })
                      : t('confirmations.attendanceSummary', {
                          from: czechDate(attendance.fromDate),
                          to: czechDate(attendance.toDate),
                          amount: czk(attendance.amountCzk),
                        })}
                  </span>
                </div>
                <GuardianConfirmationPdfButton
                  registrationId={registration.id}
                  participantId={participant.id}
                  kind="attendance_confirmation"
                  versionKey={attendance.updatedAt}
                />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </Card>
  );
}
