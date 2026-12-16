import { QrCodeIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { bankAccountSchema } from '@repo/schema/organisations';
import { qrPlatbaOf } from '@repo/schema/payments';

import { PaymentRow } from '@/components/payment-row';
import { QrCode } from '@/components/qr-code';

interface BankAccountQrPreviewProps {
  bankAccountInput: string;
  campName: string;
}

const SAMPLE_AMOUNT = 4500;
const SAMPLE_VS = '27123456';

// Live mini preview of a Guardian's QR platba + Variable symbol as the Owner types the bank account.
export function BankAccountQrPreview({ bankAccountInput, campName }: BankAccountQrPreviewProps) {
  const { t } = useTranslation('setupWizard');
  const parsed = bankAccountSchema.safeParse(bankAccountInput);
  const canonical = parsed.success ? parsed.data : null;
  const payload =
    canonical === null
      ? null
      : qrPlatbaOf({
          account: canonical,
          amount: SAMPLE_AMOUNT,
          variableSymbol: SAMPLE_VS,
          dueDate: null,
          message: campName,
        });

  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-border bg-muted/40 p-5">
      <div className="flex flex-col gap-0.5">
        <span className="font-display text-base font-bold">{t('step1.preview.title')}</span>
        <span className="text-[13px] text-muted-foreground">{t('step1.preview.subtitle', { camp: campName })}</span>
      </div>
      {payload === null || canonical === null ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card px-4 py-8 text-center">
          <QrCodeIcon aria-hidden="true" className="size-8 text-muted-foreground" />
          <p className="max-w-xs text-sm text-muted-foreground">{t('step1.preview.empty')}</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-start">
          <div className="flex w-36 shrink-0 flex-col items-center gap-1.5 text-center">
            <QrCode payload={payload} alt={t('step1.preview.qrAlt')} />
            <span className="text-xs text-muted-foreground">{t('step1.preview.qrHint')}</span>
          </div>
          <div className="flex w-full min-w-0 flex-1 flex-col gap-2 text-sm">
            <PaymentRow label={t('step1.preview.amountLabel')} value={t('step1.preview.amountValue')} />
            <PaymentRow label={t('step1.preview.accountLabel')} value={canonical} />
            <PaymentRow label={t('step1.preview.vsLabel')} value={t('step1.preview.vsValue')} />
          </div>
        </div>
      )}
    </div>
  );
}
