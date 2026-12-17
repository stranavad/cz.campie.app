import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { OrganisationSettings } from '@repo/schema/organisations';

import { useAppForm } from '@/core/form';
import { useUpdateOrganisationSettingsMutation } from '@/features/organisation-settings/api/organisation-settings.queries';
import {
  identityFormSchema,
  identityFormValues,
} from '@/features/organisation-settings/components/identity-form/identity-form.schema';
import { toast } from '@/lib/toast';

export function useIdentityForm(organisationId: string, settings: OrganisationSettings) {
  const { t } = useTranslation('organisationSettings');
  const update = useUpdateOrganisationSettingsMutation(organisationId);
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: identityFormValues(settings),
    validators: { onChange: identityFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        // parse() applies the schema's trimming before sending.
        const saved = await update.mutateAsync(identityFormSchema.parse(value));

        formApi.reset(identityFormValues(saved));
        toast.success(t('saved'), { id: 'org-identity' });
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, failed };
}
