import { useTranslation } from 'react-i18next';

import { SettingSwitch } from '@/components/setting-switch';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { withForm } from '@/core/form';
import { campFormOptions } from '@/features/camps/components/camp-form/camp-form.schema';

// The modules whose features exist so far; the others (health log, Oddíly, Vedoucí)
// come with their stages and stay as saved until then.
const SWITCHABLE_MODULES = ['consents', 'documents', 'generatedDocuments', 'healthRecord', 'invoiceRequests'] as const;

// The parts of the Camp guardians see, switched on or off.
export const CampModulesCard = withForm({
  ...campFormOptions,
  props: { canWrite: false },
  render: function CampModulesCard({ form, canWrite }) {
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
            </div>
          ))}
        </fieldset>
      </Card>
    );
  },
});
