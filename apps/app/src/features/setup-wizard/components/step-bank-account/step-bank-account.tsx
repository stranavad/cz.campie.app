import { ArrowRightIcon, CheckCircle2Icon, InfoIcon, LockIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { BankAccountQrPreview } from '@/features/setup-wizard/components/step-bank-account/bank-account-qr-preview';
import { useStepBankAccount } from '@/features/setup-wizard/components/step-bank-account/use-step-bank-account.hook';

interface StepBankAccountProps {
  organisationId: string;
  campName: string;
  isOwner: boolean;
  bankAccountSet: boolean;
  onNext: () => void;
}

// Step 1: focused bank account input (Owner only; non-Owners see who sets it) with live QR platba preview.
export function StepBankAccount({ organisationId, campName, isOwner, bankAccountSet, onNext }: StepBankAccountProps) {
  const { t } = useTranslation('setupWizard');
  const inputId = useId();
  const step = useStepBankAccount(organisationId, isOwner, onNext);

  if (!isOwner) {
    return (
      <Card className="gap-5">
        <div className="flex flex-col gap-1">
          <CardTitle>{t('step1.title')}</CardTitle>
          <CardDescription>{t('step1.description')}</CardDescription>
        </div>
        <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-border bg-muted/50 p-4">
          {bankAccountSet ? (
            <CheckCircle2Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-foreground" />
          ) : (
            <LockIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{t('step1.ownerOnly.title')}</span>
              {bankAccountSet ? <Badge variant="success">{t('steps.done')}</Badge> : null}
            </div>
            <p className="text-sm text-muted-foreground">
              {t(bankAccountSet ? 'step1.ownerOnly.done' : 'step1.ownerOnly.missing')}
            </p>
          </div>
        </div>
        <div className="flex justify-end border-t border-border-subtle pt-4">
          <Button type="button" onClick={onNext}>
            {t('nav.next')}
            <ArrowRightIcon aria-hidden="true" />
          </Button>
        </div>
      </Card>
    );
  }

  if (step.isLoading) {
    return <p className="text-muted-foreground">{t('loading')}</p>;
  }

  return (
    <Card className="gap-6">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('step1.title')}</CardTitle>
        <CardDescription>{t('step1.description')}</CardDescription>
      </div>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void step.submit();
        }}
      >
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor={inputId}>{t('step1.bankAccount')}</FieldLabel>
              <Input
                id={inputId}
                value={step.value}
                placeholder={t('step1.bankAccountPlaceholder')}
                aria-invalid={step.error === 'invalid'}
                onChange={(event) => step.setValue(event.target.value)}
              />
              <FieldDescription>{t('step1.bankAccountHint')}</FieldDescription>
              {step.error === 'invalid' ? <FieldError>{t('step1.invalidAccount')}</FieldError> : null}
            </Field>
            <div className="flex items-start gap-2.5 rounded-2xl bg-muted px-3.5 py-3 text-[13px] text-muted-foreground">
              <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <p>{t('step1.comgateNote')}</p>
            </div>
          </div>
          <BankAccountQrPreview bankAccountInput={step.value} campName={campName} />
        </div>
        {step.error === 'failed' ? (
          <Alert variant="danger" role="alert">
            {t('failure')}
          </Alert>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
          <Button type="button" variant="ghost" onClick={onNext}>
            {t('nav.skip')}
          </Button>
          <Button type="submit" disabled={step.isSaving}>
            {step.isSaving ? t('nav.saving') : t('nav.saveAndContinue')}
            <ArrowRightIcon aria-hidden="true" />
          </Button>
        </div>
      </form>
    </Card>
  );
}
