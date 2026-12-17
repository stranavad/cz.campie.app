import { ExternalLinkIcon, PlugZapIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { PaymentGatewayConnectionTestResult } from '@repo/schema/organisations';

import { Button } from '@/components/ui/button';
import { FormMessage } from '@/features/organisation-settings/components/form-message';

interface PaymentGatewayVerificationProps {
  connectionTest: PaymentGatewayConnectionTestResult | null;
  isTestingConnection: boolean;
  onTestConnection: () => void;
  testPaymentUrl: string | null;
  testPaymentFailed: boolean;
  isCreatingTestPayment: boolean;
  onStartTestPayment: () => void;
}

export function PaymentGatewayVerification({
  connectionTest,
  isTestingConnection,
  onTestConnection,
  testPaymentUrl,
  testPaymentFailed,
  isCreatingTestPayment,
  onStartTestPayment,
}: PaymentGatewayVerificationProps) {
  const { t } = useTranslation('organisationSettings');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={isTestingConnection} onClick={onTestConnection}>
          <PlugZapIcon aria-hidden="true" className="size-4" />
          {isTestingConnection ? t('paymentGateway.test.testing') : t('paymentGateway.test.checkConnection')}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={isCreatingTestPayment} onClick={onStartTestPayment}>
          <ExternalLinkIcon aria-hidden="true" className="size-4" />
          {isCreatingTestPayment ? t('paymentGateway.test.creatingPayment') : t('paymentGateway.test.testPayment')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t('paymentGateway.test.hint')}</p>
      {connectionTest === null ? null : connectionTest.ok ? (
        <FormMessage tone="success">
          {t('paymentGateway.test.connectionOk', { count: connectionTest.methodCount })}
        </FormMessage>
      ) : (
        <FormMessage tone="danger">
          {connectionTest.reason === 'invalid_credentials'
            ? t('paymentGateway.test.invalidCredentials')
            : t('paymentGateway.test.gatewayError')}
        </FormMessage>
      )}
      {testPaymentUrl === null ? null : (
        <FormMessage tone="success">
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span>{t('paymentGateway.test.paymentReady')}</span>
            <a
              href={testPaymentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline underline-offset-2"
            >
              {t('paymentGateway.test.openGateway')}
            </a>
          </span>
        </FormMessage>
      )}
      {testPaymentFailed ? <FormMessage tone="danger">{t('paymentGateway.test.paymentFailed')}</FormMessage> : null}
    </div>
  );
}
