import { useTranslation } from 'react-i18next';

import type { GuardianRegistration } from '@repo/schema/portal';
import { czechDate, czk } from '@repo/schema/shared';

import { PaymentRow } from '@/components/payment-row';

interface PriceBreakdownBodyProps {
  registration: GuardianRegistration;
}

// The price lines, adjustments, total and every payment received, shared by full and compact payment cards.
export function PriceBreakdownBody({ registration }: PriceBreakdownBodyProps) {
  const { t } = useTranslation('portal');
  const { t: tRegistration } = useTranslation('registration');
  const nameAt = (position: number | null) => {
    const participant = registration.participants.find((candidate) => candidate.position === position);

    return participant === undefined
      ? null
      : t('participant', { first: participant.firstName, last: participant.lastName });
  };

  return (
    <div className="flex flex-col gap-4 pt-2 text-sm">
      <section className="flex flex-col gap-1.5">
        <h4 className="text-[13px] font-bold text-muted-foreground">{t('price')}</h4>
        {registration.priceLines.map((line, index) => {
          const name = nameAt(line.participant);
          const label = line.label ?? tRegistration(`price.kinds.${line.kind}`);

          return (
            <PaymentRow
              key={index}
              label={name === null ? label : t('lineOf', { line: label, participant: name })}
              value={czk(line.amount)}
            />
          );
        })}
        {registration.adjustments.map((adjustment, index) => (
          <PaymentRow key={`adjustment-${index}`} label={t('adjustment')} value={czk(adjustment.amount)} />
        ))}
        <PaymentRow label={t('total')} value={czk(registration.total)} strong />
      </section>
      <section className="flex flex-col gap-1.5">
        <h4 className="text-[13px] font-bold text-muted-foreground">{t('payments')}</h4>
        {registration.payments.length === 0 ? <p className="text-muted-foreground">{t('noPayments')}</p> : null}
        {registration.payments.map((entry, index) => (
          <PaymentRow key={index} label={czechDate(entry.paidOn)} value={czk(entry.amount)} />
        ))}
        {registration.balance < 0 ? (
          <PaymentRow label={t('overpaid')} value={czk(-registration.balance)} strong />
        ) : (
          <PaymentRow label={t('balance')} value={czk(registration.balance)} strong />
        )}
      </section>
    </div>
  );
}
