import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowRightIcon, CheckCircle2Icon, ExternalLinkIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { RegistrationForm } from '@repo/schema/camps';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { useRegistrationFormQuery } from '@/core/camps';
import { LockedCoreFieldsCard } from '@/core/registration-form';
import { useStepRegistrationForm } from '@/features/setup-wizard/components/step-registration-form/use-step-registration-form.hook';
import { WizardDeclarationsList } from '@/features/setup-wizard/components/step-registration-form/wizard-declarations-list';
import { WizardStandardFields } from '@/features/setup-wizard/components/step-registration-form/wizard-standard-fields';

interface StepRegistrationFormProps {
  organisationId: string;
  campId: string;
  canWrite: boolean;
  onBack: () => void;
  onNext: () => void;
}

// Step 4 wrapper: loads the Camp's pre-populated registration form draft before mounting the editor.
export function StepRegistrationForm({ organisationId, campId, canWrite, onBack, onNext }: StepRegistrationFormProps) {
  const { t } = useTranslation('setupWizard');
  const query = useRegistrationFormQuery(organisationId, campId);

  if (query.isPending) {
    return <p className="text-muted-foreground">{t('loading')}</p>;
  }

  if (query.data === undefined) {
    return <Alert variant="danger">{t('error')}</Alert>;
  }

  return (
    <StepRegistrationFormEditor
      organisationId={organisationId}
      campId={campId}
      form={query.data}
      canWrite={canWrite}
      onBack={onBack}
      onNext={onNext}
    />
  );
}

interface StepRegistrationFormEditorProps extends StepRegistrationFormProps {
  form: RegistrationForm;
}

function StepRegistrationFormEditor({
  organisationId,
  campId,
  form,
  canWrite,
  onBack,
  onNext,
}: StepRegistrationFormEditorProps) {
  const { t } = useTranslation('setupWizard');
  const step = useStepRegistrationForm(organisationId, campId, form, onNext);

  return (
    <Card className="gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>{t('step4.title')}</CardTitle>
          <CardDescription>{t('step4.description')}</CardDescription>
        </div>
        {form.latest === null ? (
          <Badge variant="warning" dot>
            {t('step4.unpublishedBadge')}
          </Badge>
        ) : (
          <Badge variant="success" dot>
            {t('step4.publishedBadge', { version: form.latest.version })}
          </Badge>
        )}
      </div>

      <LockedCoreFieldsCard />

      <WizardStandardFields definition={step.definition} canWrite={canWrite} onChange={step.setStandardField} />

      <WizardDeclarationsList
        organisationId={organisationId}
        campId={campId}
        declarations={step.declarations}
        missingDocumentCount={step.missingDocumentCount}
        canWrite={canWrite}
        uploadFailed={step.uploadFailed}
        linkOf={step.linkOf}
        onReplace={step.replaceDeclaration}
        onAttach={step.attachDeclarationFile}
        onRemove={step.removeDeclaration}
        onAdd={step.addDeclaration}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        <span>{t('step4.customFieldsHint')}</span>
        <Link
          to="/platform/tabory"
          search={{ tabor: campId, sekce: 'formular' }}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          {t('step4.openFullBuilder')}
          <ExternalLinkIcon aria-hidden="true" />
        </Link>
      </div>

      {step.status === 'draftSaved' ? (
        <Alert variant="success">
          <CheckCircle2Icon aria-hidden="true" />
          <span>{t('step4.draftSaved')}</span>
        </Alert>
      ) : null}
      {step.status === 'published' ? (
        <Alert variant="success">
          <CheckCircle2Icon aria-hidden="true" />
          <span>{t('step4.publishedSuccess')}</span>
        </Alert>
      ) : null}
      {step.status === 'invalidDeclarations' ? (
        <Alert variant="danger" role="alert">
          {t('step4.invalidDraft')}
        </Alert>
      ) : null}
      {step.status === 'invalidDefinition' ? (
        <Alert variant="danger" role="alert">
          {t('step4.invalidForm')}
        </Alert>
      ) : null}
      {step.status === 'failed' ? (
        <Alert variant="danger" role="alert">
          {t('failure')}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
        <Button type="button" variant="ghost" onClick={onBack}>
          <ArrowLeftIcon aria-hidden="true" />
          {t('nav.back')}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite ? (
            <>
              <Button type="button" variant="outline" disabled={step.isSaving} onClick={step.saveDraft}>
                {t('step4.saveDraftOnly')}
              </Button>
              <Button type="button" disabled={step.isSaving} onClick={step.saveAndPublish}>
                {step.isSaving ? t('nav.saving') : t('step4.publishAndContinue')}
                <ArrowRightIcon aria-hidden="true" />
              </Button>
            </>
          ) : (
            <Button type="button" onClick={onNext}>
              {t('step4.continueToPreview')}
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
