import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Camp } from '@repo/schema/camps';

import { useAppForm } from '@/core/form';
import { useUpdateCampMutation } from '@/features/camps/api/camps.queries';
import {
  notificationEmailsChangeOf,
  notificationEmailsFormSchema,
  notificationEmailsFormValues,
} from '@/features/camps/components/email-texts-section/notification-emails-form.schema';
import { toast } from '@/lib/toast';

export function useNotificationEmailsForm(organisationId: string, camp: Camp) {
  const { t } = useTranslation('camps');
  const update = useUpdateCampMutation(organisationId, camp.id);
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: notificationEmailsFormValues(camp),
    validators: { onChange: notificationEmailsFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        formApi.reset(notificationEmailsFormValues(await update.mutateAsync(notificationEmailsChangeOf(value))));
        toast.success(t('saved'), { id: `notification-emails-${camp.id}` });
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, failed };
}
