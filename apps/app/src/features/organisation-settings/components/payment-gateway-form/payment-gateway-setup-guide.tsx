import { ChevronDownIcon, InfoIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PaymentGatewayCopyUrl } from '@/features/organisation-settings/components/payment-gateway-form/payment-gateway-copy-url';

interface PaymentGatewaySetupGuideProps {
  returnUrl: string;
  webhookUrl: string;
  defaultOpen: boolean;
}

const SETTING_KEYS = ['active', 'name', 'creationMode', 'allowedIps', 'emailNotifications', 'sdkAndShopify'] as const;

export function PaymentGatewaySetupGuide({ returnUrl, webhookUrl, defaultOpen }: PaymentGatewaySetupGuideProps) {
  const { t } = useTranslation('organisationSettings');
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-2xl border border-border bg-muted/50">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-foreground"
      >
        <span className="flex items-center gap-2">
          <InfoIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          {t('paymentGateway.guide.title')}
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div className="flex flex-col gap-4 border-t border-border-subtle px-4 py-4 text-sm">
          <p className="text-xs text-muted-foreground">{t('paymentGateway.guide.where')}</p>
          <div className="flex flex-col gap-1.5">
            <h4 className="text-xs font-semibold text-foreground">{t('paymentGateway.guide.settingsTitle')}</h4>
            <dl className="grid gap-2 rounded-xl border border-border bg-card p-3 text-xs sm:grid-cols-[minmax(11rem,auto)_1fr]">
              {SETTING_KEYS.map((key) => (
                <div key={key} className="contents">
                  <dt className="font-medium text-foreground">{t(`paymentGateway.guide.settings.${key}.label`)}</dt>
                  <dd className="text-muted-foreground">{t(`paymentGateway.guide.settings.${key}.value`)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-semibold text-foreground">{t('paymentGateway.guide.urlsTitle')}</h4>
            <PaymentGatewayCopyUrl
              label={t('paymentGateway.guide.returnUrlLabel')}
              description={t('paymentGateway.guide.returnUrlHint')}
              url={returnUrl}
            />
            <PaymentGatewayCopyUrl
              label={t('paymentGateway.guide.webhookUrlLabel')}
              description={t('paymentGateway.guide.webhookUrlHint')}
              url={webhookUrl}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t('paymentGateway.guide.credentialsHint')}</p>
        </div>
      ) : null}
    </div>
  );
}
