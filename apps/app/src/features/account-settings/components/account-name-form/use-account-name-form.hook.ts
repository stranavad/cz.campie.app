import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppForm } from '@/core/form';
import { useRenameMutation } from '@/features/account-settings/api/account-settings.queries';
import { accountNameFormSchema } from '@/features/account-settings/components/account-name-form/account-name-form.schema';
import { toast } from '@/lib/toast';

export function useAccountNameForm(name: { firstName: string | null; lastName: string | null }) {
  const { t } = useTranslation();
  const rename = useRenameMutation();
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: { firstName: name.firstName ?? '', lastName: name.lastName ?? '' },
    validators: { onChange: accountNameFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        const parsed = accountNameFormSchema.parse(value);
        await rename.mutateAsync(parsed);
        formApi.reset(parsed);
        toast.success(t('accountSettings.nameSaved'), { id: 'account-name' });
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, failed };
}
