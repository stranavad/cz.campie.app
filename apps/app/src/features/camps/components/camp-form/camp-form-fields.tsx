import { useTranslation } from 'react-i18next';

import type { Camp } from '@repo/schema/camps';

import { Alert } from '@/components/ui/alert';
import { CampContactCard } from '@/features/camps/components/camp-form/camp-contact-card';
import { CampDetailsCard } from '@/features/camps/components/camp-form/camp-details-card';
import { CampGuardiansCard } from '@/features/camps/components/camp-form/camp-guardians-card';
import { CampModulesCard } from '@/features/camps/components/camp-form/camp-modules-card';
import { useCampForm } from '@/features/camps/components/camp-form/use-camp-form.hook';

interface CampFormFieldsProps {
  organisationId: string;
  camp: Camp;
  canWrite: boolean;
}

// The Camp's identity, contact and lock date save via the floating UnsavedDock; module switches auto-save on
// toggle. The Sibling discount is on the discounts tab, the team's addresses on the e-mails tab.
export function CampFormFields({ organisationId, camp, canWrite }: CampFormFieldsProps) {
  const { t } = useTranslation('camps');
  const { form, failed, pagesAddress } = useCampForm(organisationId, camp);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {failed ? (
        <Alert variant="danger" role="alert">
          {t('failure')}
        </Alert>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-3">
          <CampDetailsCard
            form={form}
            canWrite={canWrite}
            pagesAddress={pagesAddress}
            organisationId={organisationId}
            campId={camp.id}
          />
          <CampContactCard form={form} canWrite={canWrite} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <CampModulesCard organisationId={organisationId} camp={camp} canWrite={canWrite} />
          <CampGuardiansCard form={form} canWrite={canWrite} />
        </div>
      </div>
      {canWrite ? (
        <form.AppForm>
          <form.UnsavedBar id={`camp-basics-${camp.id}`} label={t('camp.title')} />
        </form.AppForm>
      ) : null}
    </form>
  );
}
