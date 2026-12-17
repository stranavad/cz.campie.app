import { Link } from '@tanstack/react-router';
import { AlertTriangleIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Camp, UpdateCampBody } from '@repo/schema/camps';

import { SettingSwitch } from '@/components/setting-switch';
import { Alert, AlertContent } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { useUpdateCampMutation } from '@/features/camps/api/camps.queries';
import { toast } from '@/lib/toast';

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

interface CampModulesCardProps {
  organisationId: string;
  camp: Camp;
  canWrite: boolean;
}

// The parts of the Camp guardians see, switched on or off with immediate auto-save and toast feedback.
export function CampModulesCard({ organisationId, camp, canWrite }: CampModulesCardProps) {
  const { t } = useTranslation('camps');
  const update = useUpdateCampMutation(organisationId, camp.id);

  const applyChange = (body: UpdateCampBody) => {
    update.mutate(body, {
      onSuccess: () => toast.success(t('saved'), { id: 'camp-modules' }),
      onError: () => toast.error(t('failure'), { id: 'camp-modules' }),
    });
  };

  return (
    <Card className="gap-1">
      <CardTitle>{t('modules.title')}</CardTitle>
      <CardDescription className="mb-2">{t('modules.intro')}</CardDescription>
      <fieldset disabled={!canWrite || update.isPending} className="flex min-w-0 flex-col">
        <legend className="sr-only">{t('modules.title')}</legend>
        {SWITCHABLE_MODULES.map((module) => (
          <div key={module} className="flex flex-col">
            <SettingSwitch
              label={t(`modules.${module}`)}
              description={t(`modules.descriptions.${module}`)}
              checked={camp.modules[module]}
              onCheckedChange={(checked) => applyChange({ modules: { [module]: checked } })}
              className="border-t border-border-subtle py-3"
            />
            {module === 'generatedDocuments' && camp.modules.generatedDocuments ? (
              <SettingSwitch
                label={t('modules.guardianRegistrationConfirmation.label')}
                description={t('modules.guardianRegistrationConfirmation.description')}
                checked={camp.guardianRegistrationConfirmationEnabled}
                onCheckedChange={(checked) => applyChange({ guardianRegistrationConfirmationEnabled: checked })}
                className="ml-4 border-t border-border-subtle py-3 pl-3"
              />
            ) : null}
            {module === 'campLetters' && camp.modules.campLetters ? (
              <SettingSwitch
                label={t('modules.campLettersShareLinks.label')}
                description={t('modules.campLettersShareLinks.description')}
                checked={camp.campLettersShareLinksEnabled}
                onCheckedChange={(checked) => applyChange({ campLettersShareLinksEnabled: checked })}
                className="ml-4 border-t border-border-subtle py-3 pl-3"
              />
            ) : null}
            {module === 'oddily' && camp.oddilyGenderWarning && camp.modules.oddily ? (
              <Alert variant="warning" className="mb-3 flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <AlertTriangleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <AlertContent>
                    <p>{t('modules.oddilyGenderWarning')}</p>
                  </AlertContent>
                </div>
                <Link
                  to="/platform/tabory"
                  search={{ tabor: camp.id, sekce: 'formular' }}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {t('modules.openRegistrationForm')}
                </Link>
              </Alert>
            ) : null}
          </div>
        ))}
      </fieldset>
    </Card>
  );
}
