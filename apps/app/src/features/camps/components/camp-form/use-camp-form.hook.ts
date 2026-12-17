import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Camp } from '@repo/schema/camps';

import { config } from '@/config';
import { useCurrentMembership } from '@/core/account';
import { useAppForm } from '@/core/form';
import { useUpdateCampMutation } from '@/features/camps/api/camps.queries';
import { campChangeOf, campFormOptions, campFormValues } from '@/features/camps/components/camp-form/camp-form.schema';
import { HttpError } from '@/lib/api';
import { toast } from '@/lib/toast';

export function useCampForm(organisationId: string, camp: Camp) {
  const { t } = useTranslation('camps');
  const { membership } = useCurrentMembership();
  const update = useUpdateCampMutation(organisationId, camp.id);
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    ...campFormOptions,
    defaultValues: campFormValues(camp),
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        const saved = await update.mutateAsync(campChangeOf(value));

        formApi.reset(campFormValues(saved));
        toast.success(t('saved'), { id: `camp-basics-${camp.id}` });
      } catch (error) {
        // A slug another Camp has or had is shown at the slug; the form keeps its values.
        if (error instanceof HttpError && error.code === 'camp_slug_taken') {
          formApi.setFieldMeta('slug', (meta) => ({ ...meta, errorMap: { ...meta.errorMap, onSubmit: error.code } }));
        } else {
          setFailed(true);
        }
      }
    },
  });

  return {
    form,
    failed,
    // Where the Camp's page lives, up to its slug.
    pagesAddress: `${membership?.organisation.subdomain ?? ''}.${config.platformDomain}/`,
  };
}
