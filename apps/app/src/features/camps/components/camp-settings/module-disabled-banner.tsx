import { EyeOffIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Alert, AlertContent, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useCampQuery, useUpdateCampMutation } from '@/features/camps/api/camps.queries';
import type { SectionCampModule } from '@/features/camps/components/camp-settings/camp-settings-section.constant';
import { toast } from '@/lib/toast';

interface ModuleDisabledBannerProps {
  organisationId: string;
  campId: string;
  module: SectionCampModule;
  canWrite: boolean;
}

// Prominent notice at the top of a module-gated Camp settings tab when the module is off, with a 1-click
// button to turn it on for Guardians without going back to the first tab.
export function ModuleDisabledBanner({ organisationId, campId, module, canWrite }: ModuleDisabledBannerProps) {
  const { t } = useTranslation('camps');
  const camp = useCampQuery(organisationId, campId);
  const update = useUpdateCampMutation(organisationId, campId);

  if (camp.data === undefined || camp.data.modules[module]) {
    return null;
  }

  const moduleName = t(`modules.${module}`);

  return (
    <Alert variant="warning" className="flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <EyeOffIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <AlertContent>
          <AlertTitle>{t('moduleBanner.title', { module: moduleName })}</AlertTitle>
          <p>{t('moduleBanner.description')}</p>
          {update.isError ? (
            <p role="alert" className="font-semibold text-danger-foreground">
              {t('moduleBanner.enableFailed')}
            </p>
          ) : null}
        </AlertContent>
      </div>
      {canWrite ? (
        <Button
          type="button"
          size="sm"
          disabled={update.isPending}
          onClick={() =>
            update.mutate(
              { modules: { [module]: true } },
              { onSuccess: () => toast.success(t('saved'), { id: 'camp-modules' }) },
            )
          }
        >
          {t(update.isPending ? 'moduleBanner.enabling' : 'moduleBanner.enable')}
        </Button>
      ) : null}
    </Alert>
  );
}
