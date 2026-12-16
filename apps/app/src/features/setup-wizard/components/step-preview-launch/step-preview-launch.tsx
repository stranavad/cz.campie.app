import { ArrowLeftIcon, CheckIcon, ClockIcon, CopyIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Account } from '@repo/schema/admins';
import type { GetSetupProgressResponse } from '@repo/schema/organisations';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { config } from '@/config';
import { CampPageView } from '@/core/camp-page';
import { EmailPreviewTab } from '@/features/setup-wizard/components/step-preview-launch/email-preview-tab';
import { FormPreviewTab } from '@/features/setup-wizard/components/step-preview-launch/form-preview-tab';
import { useStepPreviewLaunch } from '@/features/setup-wizard/components/step-preview-launch/use-step-preview-launch.hook';

interface StepPreviewLaunchProps {
  organisation: Account['memberships'][number]['organisation'];
  campId: string;
  progress: GetSetupProgressResponse;
  canWrite: boolean;
  onBack: () => void;
  onGoToStep: (step: number) => void;
}

// Step 5: 3-tab live preview using the Camp's real data + copyable URL or calm pending badge + completion.
export function StepPreviewLaunch({
  organisation,
  campId,
  progress,
  canWrite,
  onBack,
  onGoToStep,
}: StepPreviewLaunchProps) {
  const { t } = useTranslation('setupWizard');
  const step = useStepPreviewLaunch(organisation.id, campId, canWrite);

  if (step.isLoading) {
    return <p className="text-muted-foreground">{t('loading')}</p>;
  }

  if (step.preview === undefined || step.form === undefined) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  const publicHost = `${organisation.subdomain}.${config.platformDomain}`;
  const publicUrl = `https://${publicHost}/${step.preview.camp.slug}`;
  const isPending = organisation.status === 'pending';

  const missingLabels = [
    ...(progress.bankAccount ? [] : [t('steps.bankAccount')]),
    ...(progress.turnus ? [] : [t('steps.turnus')]),
    ...(progress.registrationForm ? [] : [t('steps.registrationForm')]),
  ];

  return (
    <div className="flex flex-col gap-6">
      <Card className="gap-5">
        <div className="flex flex-col gap-1">
          <CardTitle>{t('step5.title')}</CardTitle>
          <CardDescription>{t('step5.description', { camp: step.preview.camp.name })}</CardDescription>
        </div>

        <SegmentedControl aria-label={t('step5.tabs.label')} className="self-start">
          <SegmentedControlItem selected={step.activeTab === 'page'} onClick={() => step.setActiveTab('page')}>
            {t('step5.tabs.page')}
          </SegmentedControlItem>
          <SegmentedControlItem selected={step.activeTab === 'form'} onClick={() => step.setActiveTab('form')}>
            {t('step5.tabs.form')}
          </SegmentedControlItem>
          <SegmentedControlItem selected={step.activeTab === 'email'} onClick={() => step.setActiveTab('email')}>
            {t('step5.tabs.email')}
          </SegmentedControlItem>
        </SegmentedControl>

        {step.activeTab === 'page' ? (
          <div className="flex flex-col gap-4">
            {step.preview.turnusy.length === 0 ? (
              <Alert variant="warning">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{t('step5.pageTab.noTurnus')}</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => onGoToStep(3)}>
                    {t('step5.pageTab.goToTurnus')}
                  </Button>
                </div>
              </Alert>
            ) : null}
            <div className="overflow-hidden rounded-3xl border border-border bg-background px-4 sm:px-6">
              <CampPageView
                camp={step.preview.camp}
                turnusy={step.preview.turnusy}
                actionOf={(turnus) => (
                  <Button
                    type="button"
                    size="sm"
                    className="bg-brand text-brand-foreground hover:bg-brand/90"
                    onClick={() => step.openFormForTurnus(turnus)}
                  >
                    {t('step5.pageTab.tryForm')}
                  </Button>
                )}
              />
            </div>
          </div>
        ) : null}

        {step.activeTab === 'form' ? (
          <FormPreviewTab
            camp={step.preview.camp}
            turnus={step.activeTurnus}
            form={step.form}
            onGoToFormStep={() => onGoToStep(4)}
          />
        ) : null}

        {step.activeTab === 'email' ? (
          <EmailPreviewTab
            organisationId={organisation.id}
            campId={campId}
            canWrite={canWrite}
            bankAccountSet={progress.bankAccount}
          />
        ) : null}
      </Card>

      <Card className="gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{t(isPending ? 'step5.launch.titlePending' : 'step5.launch.titleApproved')}</CardTitle>
          {isPending ? (
            <Badge variant="warning" dot>
              <ClockIcon aria-hidden="true" />
              {t('step5.launch.pendingBadge')}
            </Badge>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {t(isPending ? 'step5.launch.pendingDescription' : 'step5.launch.approvedDescription')}
        </p>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-muted/50 px-4 py-3">
          <code className="min-w-0 flex-1 font-mono text-sm break-all">{publicUrl}</code>
          <Button type="button" variant="outline" size="sm" onClick={() => void step.copyUrl(publicUrl)}>
            {step.copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            {t(step.copied ? 'step5.launch.copiedUrl' : 'step5.launch.copyUrl')}
          </Button>
        </div>

        {missingLabels.length > 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t('step5.launch.missingHint', { items: missingLabels.join(', ') })}
          </p>
        ) : null}

        {step.finishFailed ? (
          <Alert variant="danger" role="alert">
            {t('failure')}
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
          <Button type="button" variant="ghost" onClick={onBack}>
            <ArrowLeftIcon aria-hidden="true" />
            {t('nav.back')}
          </Button>
          <Button type="button" disabled={step.isFinishing} onClick={() => void step.finish()}>
            <CheckIcon aria-hidden="true" />
            {step.isFinishing ? t('step5.launch.finishing') : t('step5.launch.finish')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
