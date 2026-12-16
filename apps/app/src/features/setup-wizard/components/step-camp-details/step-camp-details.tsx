import { ArrowLeftIcon, ArrowRightIcon, Trash2Icon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { MAX_CAMP_DESCRIPTION_LENGTH } from '@repo/schema/camps';
import { accentColourSchema } from '@repo/schema/organisations';

import { FileButton } from '@/components/file-button';
import { SettingSwitch } from '@/components/setting-switch';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AccentPicker } from '@/core/branding';
import { CampMiniCardPreview } from '@/features/setup-wizard/components/step-camp-details/camp-mini-card-preview';
import { useStepCampDetails } from '@/features/setup-wizard/components/step-camp-details/use-step-camp-details.hook';

interface StepCampDetailsProps {
  organisationId: string;
  campId: string;
  canWrite: boolean;
  onBack: () => void;
  onNext: () => void;
}

// Step 2: Camp description, optional photo, accent colour with live mini-card preview, and pre-checked
// notification email toggle pre-filled with the Owner's email.
export function StepCampDetails({ organisationId, campId, canWrite, onBack, onNext }: StepCampDetailsProps) {
  const { t } = useTranslation('setupWizard');
  const descriptionId = useId();
  const emailsId = useId();
  const step = useStepCampDetails(organisationId, campId, onNext);

  if (step.isLoading) {
    return <p className="text-muted-foreground">{t('loading')}</p>;
  }

  const previewAccent = accentColourSchema.safeParse(step.accentColour).success
    ? step.accentColour
    : step.effectiveAccent;

  return (
    <Card className="gap-6">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('step2.title')}</CardTitle>
        <CardDescription>{t('step2.description')}</CardDescription>
      </div>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();

          if (canWrite) {
            void step.submit();
          } else {
            onNext();
          }
        }}
      >
        <div className="grid items-start gap-6 lg:grid-cols-5">
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-6 lg:col-span-3">
            <Field>
              <FieldLabel htmlFor={descriptionId}>{t('step2.descriptionLabel')}</FieldLabel>
              <Textarea
                id={descriptionId}
                rows={4}
                maxLength={MAX_CAMP_DESCRIPTION_LENGTH}
                placeholder={t('step2.descriptionPlaceholder')}
                value={step.description}
                onChange={(event) => step.setDescription(event.target.value)}
              />
              <FieldDescription>{t('step2.descriptionHint')}</FieldDescription>
            </Field>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">{t('step2.photoTitle')}</span>
              <span className="text-[13px] text-muted-foreground">{t('step2.photoHint')}</span>
              {canWrite ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <FileButton
                    label={t(step.photoUrl === null ? 'step2.photoUpload' : 'step2.photoReplace')}
                    accept="image/jpeg,image/png,image/webp"
                    disabled={step.isPhotoBusy}
                    onFile={(file) => void step.uploadPhoto(file)}
                  />
                  {step.photoUrl === null ? null : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={step.isPhotoBusy}
                      onClick={() => void step.deletePhoto()}
                    >
                      <Trash2Icon aria-hidden="true" />
                      {t('step2.photoRemove')}
                    </Button>
                  )}
                </div>
              ) : null}
              {step.photoFailed ? (
                <Alert variant="danger" role="alert">
                  {t('step2.photoFailed')}
                </Alert>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">{t('step2.accentTitle')}</span>
              <span className="text-[13px] text-muted-foreground">{t('step2.accentHint')}</span>
              <div className="pt-1">
                <AccentPicker value={step.accentColour} fallback={step.effectiveAccent} onPick={step.setAccentColour} />
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/35 p-4">
              <SettingSwitch
                label={t('step2.notificationsLabel')}
                description={t('step2.notificationsDescription')}
                checked={step.notifyEnabled}
                onCheckedChange={step.setNotifyEnabled}
              />
              {step.notifyEnabled ? (
                <Field>
                  <FieldLabel htmlFor={emailsId}>{t('step2.notificationsEmails')}</FieldLabel>
                  <Input
                    id={emailsId}
                    type="text"
                    placeholder={t('step2.notificationsEmailsPlaceholder')}
                    value={step.notificationInput}
                    aria-invalid={step.emailError}
                    onChange={(event) => step.setNotificationInput(event.target.value)}
                  />
                  <FieldDescription>{t('step2.notificationsEmailsHint')}</FieldDescription>
                  {step.emailError ? <FieldError>{t('step2.notificationsInvalid')}</FieldError> : null}
                </Field>
              ) : null}
            </div>
          </fieldset>

          <div className="min-w-0 lg:col-span-2">
            <CampMiniCardPreview
              campName={step.campName}
              description={step.description}
              accentColour={previewAccent}
              photoUrl={step.photoUrl}
            />
          </div>
        </div>

        {step.saveFailed ? (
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
              <Button type="button" variant="ghost" onClick={onNext}>
                {t('nav.skip')}
              </Button>
            ) : null}
            <Button type="submit" disabled={step.isSaving}>
              {canWrite ? (step.isSaving ? t('nav.saving') : t('nav.saveAndContinue')) : t('nav.next')}
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
