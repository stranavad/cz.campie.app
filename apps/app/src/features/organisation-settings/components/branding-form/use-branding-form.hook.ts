import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { OrganisationSettings } from '@repo/schema/organisations';

import { useAppForm } from '@/core/form';
import { useUpdateOrganisationSettingsMutation } from '@/features/organisation-settings/api/organisation-settings.queries';
import {
  brandingFormSchema,
  brandingFormValues,
} from '@/features/organisation-settings/components/branding-form/branding-form.schema';
import { toast } from '@/lib/toast';

export function useBrandingForm(organisationId: string, settings: OrganisationSettings) {
  const { t } = useTranslation('organisationSettings');
  const update = useUpdateOrganisationSettingsMutation(organisationId);
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: brandingFormValues(settings),
    validators: { onChange: brandingFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        const saved = await update.mutateAsync(brandingFormSchema.parse(value));

        formApi.reset(brandingFormValues(saved));
        toast.success(t('saved'), { id: 'org-branding' });
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, failed };
}
