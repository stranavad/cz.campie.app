import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Turnus } from '@repo/schema/camps';

import { useAppForm } from '@/core/form';
import { useSaveTurnusMutation } from '@/features/camps/api/camps.queries';
import {
  turnusBodyOf,
  turnusFormSchema,
  turnusFormValues,
} from '@/features/camps/components/turnus-section/turnus-form.schema';
import { toast } from '@/lib/toast';

// The id is what the admin opened, not the list's copy: a Turnus removed meanwhile then fails to save
// rather than being created anew.
export function useTurnusForm(
  organisationId: string,
  campId: string,
  { turnusId, turnus }: { turnusId: string | null; turnus: Turnus | null },
  onSaved: (turnusId: string) => void,
) {
  const { t } = useTranslation('camps');
  const save = useSaveTurnusMutation(organisationId, campId);
  const [failed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: turnusFormValues(turnus),
    validators: { onChange: turnusFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setFailed(false);

      try {
        const saved = await save.mutateAsync({ turnusId, body: turnusBodyOf(value) });

        formApi.reset(turnusFormValues(saved));
        toast.success(t('saved'), { id: `turnus-${saved.id}` });
        onSaved(saved.id);
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, failed };
}
