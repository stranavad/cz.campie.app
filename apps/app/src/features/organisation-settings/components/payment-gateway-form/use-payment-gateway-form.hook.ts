import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { setPaymentGatewayKeysBodySchema, type PaymentGatewayConnectionTestResult } from '@repo/schema/organisations';

import { useAppForm } from '@/core/form';
import {
  useCreatePaymentGatewayTestPaymentMutation,
  usePaymentGatewayQuery,
  useRemovePaymentGatewayKeysMutation,
  useSetPaymentGatewayKeysMutation,
  useTestPaymentGatewayConnectionMutation,
} from '@/features/organisation-settings/api/organisation-settings.queries';
import { toast } from '@/lib/toast';

// The Comgate keys: the secret is typed in and sent, never shown back, so the form always starts empty.
export function usePaymentGatewayForm(organisationId: string) {
  const { t } = useTranslation('organisationSettings');
  const current = usePaymentGatewayQuery(organisationId);
  const save = useSetPaymentGatewayKeysMutation(organisationId);
  const remove = useRemovePaymentGatewayKeysMutation(organisationId);
  const testConnectionMutation = useTestPaymentGatewayConnectionMutation(organisationId);
  const testPaymentMutation = useCreatePaymentGatewayTestPaymentMutation(organisationId);
  const [failed, setFailed] = useState(false);
  const [isAskingRemoval, setAskingRemoval] = useState(false);
  const [connectionTest, setConnectionTest] = useState<PaymentGatewayConnectionTestResult | null>(null);
  const [testPaymentUrl, setTestPaymentUrl] = useState<string | null>(null);
  const [testPaymentFailed, setTestPaymentFailed] = useState(false);

  const clearVerification = () => {
    setConnectionTest(null);
    setTestPaymentUrl(null);
    setTestPaymentFailed(false);
  };

  const form = useAppForm({
    defaultValues: { merchantId: '', secret: '' },
    validators: { onChange: setPaymentGatewayKeysBodySchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);
      clearVerification();

      try {
        await save.mutateAsync(setPaymentGatewayKeysBodySchema.parse(value));
        formApi.reset();
        toast.success(t('paymentGateway.saved'), { id: 'org-payment-gateway' });
      } catch {
        setFailed(true);
      }
    },
  });

  const testConnection = () => {
    setConnectionTest(null);
    testConnectionMutation.mutate(undefined, {
      onSuccess: (result) => {
        setConnectionTest(result);
      },
      onError: () => {
        setConnectionTest({ ok: false, reason: 'gateway_error' });
      },
    });
  };

  const startTestPayment = () => {
    setTestPaymentUrl(null);
    setTestPaymentFailed(false);
    testPaymentMutation.mutate(undefined, {
      onSuccess: ({ redirectUrl }) => {
        setTestPaymentUrl(redirectUrl);
        window.open(redirectUrl, '_blank', 'noopener,noreferrer');
      },
      onError: () => {
        setTestPaymentFailed(true);
      },
    });
  };

  return {
    form,
    failed,
    merchantId: current.data?.merchantId ?? null,
    returnUrl: current.data?.returnUrl ?? null,
    webhookUrl: current.data?.webhookUrl ?? null,
    isLoading: current.isPending,
    isRemoving: remove.isPending,
    isAskingRemoval,
    setAskingRemoval,
    connectionTest,
    isTestingConnection: testConnectionMutation.isPending,
    testConnection,
    testPaymentUrl,
    testPaymentFailed,
    isCreatingTestPayment: testPaymentMutation.isPending,
    startTestPayment,
    removeKeys: () => {
      setFailed(false);
      clearVerification();
      remove.mutate(undefined, {
        onSuccess: () => {
          setAskingRemoval(false);
          toast.success(t('paymentGateway.removed'), { id: 'org-payment-gateway' });
        },
        onError: () => {
          setAskingRemoval(false);
          setFailed(true);
        },
      });
    },
  };
}
