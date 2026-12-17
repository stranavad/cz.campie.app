import { useState } from 'react';

import type { Turnus } from '@repo/schema/camps';

import { useAppForm } from '@/core/form';
import { useSaveTurnusMutation } from '@/features/camps/api/camps.queries';
import {
  turnusBodyOf,
  turnusFormSchema,
  turnusFormValues,
} from '@/features/camps/components/turnus-section/turnus-form.schema';

// The id is what the admin opened, not the list's copy: a Turnus removed meanwhile then fails to save
// rather than being created anew.
export function useTurnusForm(
  organisationId: string,
  campId: string,
  { turnusId, turnus }: { turnusId: string | null; turnus: Turnus | null },
  onSaved: (turnusId: string) => void,
) {
  const save = useSaveTurnusMutation(organisationId, campId);
  const [status, setStatus] = useState<'saved' | 'failed' | null>(null);

  const form = useAppForm({
    defaultValues: turnusFormValues(turnus),
    validators: { onChange: turnusFormSchema },
    onSubmit: async ({ value, formApi }) => {
      setStatus(null);

      try {
        const saved = await save.mutateAsync({ turnusId, body: turnusBodyOf(value) });

        formApi.reset(turnusFormValues(saved));
        setStatus('saved');
        onSaved(saved.id);
      } catch {
        setStatus('failed');
      }
    },
  });

  return { form, status };
}
