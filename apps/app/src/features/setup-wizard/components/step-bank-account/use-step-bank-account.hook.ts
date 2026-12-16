import { useState } from 'react';

import { bankAccountSchema } from '@repo/schema/organisations';

import { useOrganisationSettingsQuery, useUpdateOrganisationSettingsMutation } from '@/core/organisation-settings';

export function useStepBankAccount(organisationId: string, isOwner: boolean, onNext: () => void) {
  const settings = useOrganisationSettingsQuery(organisationId, isOwner);
  const update = useUpdateOrganisationSettingsMutation(organisationId);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<'invalid' | 'failed' | null>(null);

  const value = draft ?? settings.data?.bankAccount ?? '';

  const setValue = (next: string) => {
    setDraft(next);
    setError(null);
  };

  const submit = async () => {
    const trimmed = value.trim();

    if (trimmed === '') {
      setError('invalid');

      return;
    }

    const parsed = bankAccountSchema.safeParse(trimmed);

    if (!parsed.success) {
      setError('invalid');

      return;
    }

    setError(null);

    try {
      await update.mutateAsync({ bankAccount: parsed.data });
      onNext();
    } catch {
      setError('failed');
    }
  };

  return {
    isLoading: isOwner && settings.isPending,
    value,
    setValue,
    error,
    isSaving: update.isPending,
    submit,
  };
}
