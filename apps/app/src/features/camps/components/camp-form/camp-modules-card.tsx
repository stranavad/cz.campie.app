import { Link } from '@tanstack/react-router';
import { AlertTriangleIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { SettingSwitch } from '@/components/setting-switch';
import { Alert, AlertContent } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { withForm } from '@/core/form';
import { campFormOptions } from '@/features/camps/components/camp-form/camp-form.schema';

// The modules a Camp can switch on or off in settings.
const SWITCHABLE_MODULES = [
  'consents',
  'documents',
  'generatedDocuments',
  'healthRecord',
  'campHealthLog',
  'oddily',
  'vedouci',
  'invoiceRequests',
  'campLetters',
] as const;

// The parts of the Camp guardians see, switched on or off.
export const CampModulesCard = withForm({
  ...campFormOptions,
  props: { campId: '', oddilyGenderWarning: false, canWrite: false },
  render: function CampModulesCard({ form, campId, oddilyGenderWarning, canWrite }) {
    const { t } = useTranslation('camps');

    return (
      <Card className="gap-1">
        <CardTitle>{t('modules.title')}</CardTitle>
        <CardDescription className="mb-2">{t('modules.intro')}</CardDescription>
        <fieldset disabled={!canWrite} className="flex min-w-0 flex-col">
          <legend className="sr-only">{t('modules.title')}</legend>
          {SWITCHABLE_MODULES.map((module) => (
            <div key={module} className="flex flex-col">
              <form.AppField name={`modules.${module}`}>
                {(field) => (
                  <SettingSwitch
                    label={t(`modules.${module}`)}
                    description={t(`modules.descriptions.${module}`)}
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                    className="border-t border-border-subtle py-3"
                  />
                )}
              </form.AppField>
              {module === 'generatedDocuments' ? (
                <form.Subscribe selector={(state) => state.values.modules.generatedDocuments}>
                  {(generatedEnabled) =>
                    generatedEnabled ? (
                      <form.AppField name="guardianRegistrationConfirmationEnabled">
                        {(field) => (
                          <SettingSwitch
                            label={t('modules.guardianRegistrationConfirmation.label')}
                            description={t('modules.guardianRegistrationConfirmation.description')}
                            checked={field.state.value}
                            onCheckedChange={field.handleChange}
                            className="ml-4 border-t border-border-subtle py-3 pl-3"
                          />
                        )}
                      </form.AppField>
                    ) : null
                  }
                </form.Subscribe>
              ) : null}
              {module === 'campLetters' ? (
                <form.Subscribe selector={(state) => state.values.modules.campLetters}>
                  {(campLettersEnabled) =>
                    campLettersEnabled ? (
                      <form.AppField name="campLettersShareLinksEnabled">
                        {(field) => (
                          <SettingSwitch
                            label={t('modules.campLettersShareLinks.label')}
                            description={t('modules.campLettersShareLinks.description')}
                            checked={field.state.value}
                            onCheckedChange={field.handleChange}
                            className="ml-4 border-t border-border-subtle py-3 pl-3"
                          />
                        )}
                      </form.AppField>
                    ) : null
                  }
                </form.Subscribe>
              ) : null}
              {module === 'oddily' && oddilyGenderWarning ? (
                <form.Subscribe selector={(state) => state.values.modules.oddily}>
                  {(oddilyEnabled) =>
                    oddilyEnabled ? (
                      <Alert variant="warning" className="mb-3 flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <AlertTriangleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                          <AlertContent>
                            <p>{t('modules.oddilyGenderWarning')}</p>
                          </AlertContent>
                        </div>
                        {campId !== '' ? (
                          <Link
                            to="/platform/tabory"
                            search={{ tabor: campId, sekce: 'formular' }}
                            className={buttonVariants({ variant: 'outline', size: 'sm' })}
                          >
                            {t('modules.openRegistrationForm')}
                          </Link>
                        ) : null}
                      </Alert>
                    ) : null
                  }
                </form.Subscribe>
              ) : null}
            </div>
          ))}
        </fieldset>
      </Card>
    );
  },
});
