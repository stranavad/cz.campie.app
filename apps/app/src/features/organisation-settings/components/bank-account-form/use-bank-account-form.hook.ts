import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { OrganisationSettings } from '@repo/schema/organisations';

import { useAppForm } from '@/core/form';
import { useUpdateOrganisationSettingsMutation } from '@/features/organisation-settings/api/organisation-settings.queries';
import {
  bankAccountFormSchema,
  bankAccountFormValues,
} from '@/features/organisation-settings/components/bank-account-form/bank-account-form.schema';
import { toast } from '@/lib/toast';

export function useBankAccountForm(organisationId: string, settings: OrganisationSettings) {
  const { t } = useTranslation('organisationSettings');
  const update = useUpdateOrganisationSettingsMutation(organisationId);
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: bankAccountFormValues(settings),
    validators: { onChange: bankAccountFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        // parse() brings the bank account to its canonical form before sending.
        const saved = await update.mutateAsync(bankAccountFormSchema.parse(value));

        formApi.reset(bankAccountFormValues(saved));
        toast.success(t('saved'), { id: 'org-bank-account' });
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, failed };
}
