import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useMembersQuery,
  useRequireTotpMutation,
} from '@/features/organisation-settings/api/organisation-settings.queries';
import { toast } from '@/lib/toast';

export function useTwoStepSection(organisationId: string) {
  const { t } = useTranslation('organisationSettings');
  const requireTotp = useRequireTotpMutation(organisationId);
  // The section shows only to Owners, who may list the team.
  const members = useMembersQuery(organisationId, true);
  // Switching the requirement off weakens every admin's login, so it waits for a confirmation.
  const [isConfirmingOff, setConfirmingOff] = useState(false);

  return {
    // Null until the team is known.
    withoutTotp: members.data === undefined ? null : members.data.filter((member) => !member.totpEnabled).length,
    isSaving: requireTotp.isPending,
    hasFailed: requireTotp.isError,
    setRequired: (required: boolean) =>
      required
        ? requireTotp.mutate(true, { onSuccess: () => toast.success(t('saved'), { id: 'org-totp' }) })
        : setConfirmingOff(true),
    isConfirmingOff,
    setConfirmingOff,
    switchOff: () =>
      requireTotp.mutate(false, {
        onSuccess: () => {
          setConfirmingOff(false);
          toast.success(t('saved'), { id: 'org-totp' });
        },
      }),
  };
}
