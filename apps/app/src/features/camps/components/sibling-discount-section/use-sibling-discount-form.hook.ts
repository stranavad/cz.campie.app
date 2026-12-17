import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Camp } from '@repo/schema/camps';

import { useAppForm } from '@/core/form';
import { useUpdateCampMutation } from '@/features/camps/api/camps.queries';
import {
  siblingDiscountChangeOf,
  siblingDiscountFormSchema,
  siblingDiscountFormValues,
} from '@/features/camps/components/sibling-discount-section/sibling-discount-form.schema';
import { toast } from '@/lib/toast';

export function useSiblingDiscountForm(organisationId: string, camp: Camp) {
  const { t } = useTranslation('camps');
  const update = useUpdateCampMutation(organisationId, camp.id);
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: siblingDiscountFormValues(camp),
    validators: { onChange: siblingDiscountFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        formApi.reset(siblingDiscountFormValues(await update.mutateAsync(siblingDiscountChangeOf(value))));
        toast.success(t('saved'), { id: `sibling-discount-${camp.id}` });
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, failed };
}
