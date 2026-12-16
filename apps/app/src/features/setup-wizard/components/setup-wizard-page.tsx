import { Link } from '@tanstack/react-router';
import { ChevronLeftIcon, ClockIcon, LockIcon, TentIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { IconTile } from '@/components/icon-tile';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton } from '@/components/page-skeleton';
import { Alert } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { config } from '@/config';
import { LoginRedirect } from '@/core/account';
import { StepBankAccount } from '@/features/setup-wizard/components/step-bank-account/step-bank-account';
import { StepCampDetails } from '@/features/setup-wizard/components/step-camp-details/step-camp-details';
import { StepPreviewLaunch } from '@/features/setup-wizard/components/step-preview-launch/step-preview-launch';
import { StepRegistrationForm } from '@/features/setup-wizard/components/step-registration-form/step-registration-form';
import { StepTurnus } from '@/features/setup-wizard/components/step-turnus/step-turnus';
import { useSetupWizard } from '@/features/setup-wizard/components/use-setup-wizard.hook';
import { WizardStepBar } from '@/features/setup-wizard/components/wizard-step-bar';

interface SetupWizardPageProps {
  campId: string | undefined;
  step: number | undefined;
}

// Calm, DB-state-driven 5-step Camp Setup Wizard (Wave 1), 100% usable while Organisation is pending approval.
export function SetupWizardPage({ campId, step }: SetupWizardPageProps) {
  const { t } = useTranslation('setupWizard');
  const wizard = useSetupWizard(campId, step);

  if (wizard.isSignedOut) {
    return <LoginRedirect />;
  }

  if (wizard.isLoading) {
    return (
      <PageSkeleton>
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-28 rounded-3xl" />
        <Skeleton className="h-72 rounded-3xl" />
      </PageSkeleton>
    );
  }

  if (!wizard.canRead || wizard.organisation === undefined) {
    return <EmptyState icon={<LockIcon />} title={t('noAccess')} />;
  }

  if (wizard.isError || wizard.progress === undefined) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  if (wizard.activeCamp === undefined) {
    return (
      <>
        <PageHeader title={t('header.title')} />
        <EmptyState
          icon={<TentIcon />}
          title={t('noCamp.title')}
          description={t('noCamp.description')}
          action={
            <Link to="/platform/tabory" className={buttonVariants()}>
              {t('noCamp.action')}
            </Link>
          }
        />
      </>
    );
  }

  const { organisation, activeCamp, progress, currentStep } = wizard;
  const isPending = organisation.status === 'pending';

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={
          <Link to="/platform" className={buttonVariants({ variant: 'back' })}>
            <ChevronLeftIcon aria-hidden="true" className="size-4" />
            {t('header.back')}
          </Link>
        }
        title={t('header.title')}
        description={t('header.subtitle', { camp: activeCamp.name })}
      />

      {isPending ? (
        <section className="flex flex-wrap items-start gap-3.5 rounded-3xl border border-border bg-warning/20 px-5 py-4">
          <IconTile tone="warning" className="bg-card">
            <ClockIcon />
          </IconTile>
          <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5 text-sm">
            <h2 className="font-display text-base font-bold">{t('pending.title')}</h2>
            <p className="text-foreground">
              {t('pending.description', { address: `${organisation.subdomain}.${config.platformDomain}` })}
            </p>
          </div>
        </section>
      ) : null}

      {wizard.canWrite ? null : <Alert variant="info">{t('readOnly')}</Alert>}

      <WizardStepBar steps={wizard.steps} currentStep={currentStep} onSelect={wizard.goToStep} />

      {currentStep === 1 ? (
        <StepBankAccount
          organisationId={organisation.id}
          campName={activeCamp.name}
          isOwner={wizard.isOwner}
          bankAccountSet={progress.bankAccount}
          onNext={() => wizard.goToStep(2)}
        />
      ) : null}

      {currentStep === 2 ? (
        <StepCampDetails
          key={activeCamp.id}
          organisationId={organisation.id}
          campId={activeCamp.id}
          canWrite={wizard.canWrite}
          onBack={() => wizard.goToStep(1)}
          onNext={() => wizard.goToStep(3)}
        />
      ) : null}

      {currentStep === 3 ? (
        <StepTurnus
          key={activeCamp.id}
          organisationId={organisation.id}
          campId={activeCamp.id}
          isPendingApproval={isPending}
          canWrite={wizard.canWrite}
          onBack={() => wizard.goToStep(2)}
          onNext={() => wizard.goToStep(4)}
        />
      ) : null}

      {currentStep === 4 ? (
        <StepRegistrationForm
          key={activeCamp.id}
          organisationId={organisation.id}
          campId={activeCamp.id}
          canWrite={wizard.canWrite}
          onBack={() => wizard.goToStep(3)}
          onNext={() => wizard.goToStep(5)}
        />
      ) : null}

      {currentStep === 5 ? (
        <StepPreviewLaunch
          key={activeCamp.id}
          organisation={organisation}
          campId={activeCamp.id}
          progress={progress}
          canWrite={wizard.canWrite}
          onBack={() => wizard.goToStep(4)}
          onGoToStep={wizard.goToStep}
        />
      ) : null}
    </div>
  );
}
