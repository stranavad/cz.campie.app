import { useState } from 'react';

import type { Turnus } from '@repo/schema/camps';

import { useSaveTurnusMutation } from '@/core/camps';
import { useAppForm } from '@/core/form';
import {
  wizardTurnusBodyOf,
  wizardTurnusFormSchemaOf,
  wizardTurnusFormValues,
} from '@/features/setup-wizard/components/step-turnus/wizard-turnus-form.schema';

export function useWizardTurnusForm(
  organisationId: string,
  campId: string,
  editing: Turnus | null,
  template: Turnus | null,
  onSaved: (saved: Turnus) => void,
) {
  const save = useSaveTurnusMutation(organisationId, campId);
  const [hasFailed, setFailed] = useState(false);

  const form = useAppForm({
    defaultValues: wizardTurnusFormValues(editing, template),
    validators: { onChange: wizardTurnusFormSchemaOf(editing) },
    onSubmit: async ({ value }) => {
      setFailed(false);

      try {
        const saved = await save.mutateAsync({
          turnusId: editing?.id ?? null,
          body: wizardTurnusBodyOf(value, editing),
        });
        onSaved(saved);
      } catch {
        setFailed(true);
      }
    },
  });

  return { form, hasFailed };
}
