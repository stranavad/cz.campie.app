import { Link } from '@tanstack/react-router';
import { ArrowRightIcon, ClockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Account } from '@repo/schema/admins';

import { IconTile } from '@/components/icon-tile';
import { StepProgress } from '@/components/step-progress';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { config } from '@/config';
import { SetupStepRow } from '@/features/admin-home/components/setup-step-row';
import { useSetupSteps } from '@/features/admin-home/components/use-setup-steps.hook';

interface SetupStepsProps {
  organisation: Account['memberships'][number]['organisation'];
  isOwner: boolean;
}

// "První kroky": what a new Organisation still has to set up before its first Registration, unified with
// the calm pending-approval notice while waiting for operator approval. Gone once Wave 1 is completed.
export function SetupSteps({ organisation, isOwner }: SetupStepsProps) {
  const { t } = useTranslation('adminHome');
  const setup = useSetupSteps(organisation.id, isOwner);

  if (setup === null || setup.isComplete) {
    return null;
  }

  return (
    <Card className="gap-0 p-2 sm:p-2">
      {organisation.status === 'pending' ? (
        <div className="mb-2 flex flex-wrap items-start gap-3.5 rounded-2xl bg-warning/25 px-4 py-3.5">
          <IconTile tone="warning" className="bg-card">
            <ClockIcon />
          </IconTile>
          <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5 text-sm">
            <h2 className="font-display text-base font-bold">{t('pending.title')}</h2>
            <p className="text-foreground">{t('pending.unifiedDescription', { name: organisation.displayName })}</p>
            <p className="text-[13px] break-words text-muted-foreground">
              {t('pending.address', { address: `${organisation.subdomain}.${config.platformDomain}` })}
            </p>
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-3 px-4 pt-4 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{t('setup.title')}</CardTitle>
          <Link {...setup.wizardLink} className={buttonVariants({ size: 'sm' })}>
            {t(setup.done === 0 ? 'setup.startWizard' : 'setup.continueWizard')}
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </div>
        <StepProgress
          current={setup.done}
          total={setup.steps.length}
          label={t('setup.progress', { done: setup.done, total: setup.steps.length })}
        />
      </div>
      <ol className="divide-y divide-border-subtle">
        {setup.steps.map((step) => (
          <SetupStepRow key={step.key} step={step} />
        ))}
      </ol>
    </Card>
  );
}
