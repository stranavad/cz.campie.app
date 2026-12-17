import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { RegistrationDetail } from '@repo/schema/registrations';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { useUnsavedEntry } from '@/core/unsaved';
import { useEditGuardianMutation } from '@/features/participants/api/participants.queries';
import { EditorTile } from '@/features/participants/components/editing/editor-tile';
import { toast } from '@/lib/toast';

interface GuardianEditorProps {
  organisationId: string;
  registrationId: string;
  guardian: RegistrationDetail['guardians'][number];
}

// One guardian's name and contacts; saves through the floating UnsavedDock whenever changed.
export function GuardianEditor({ organisationId, registrationId, guardian }: GuardianEditorProps) {
  const { t } = useTranslation('participants');
  const { t: tCommon } = useTranslation();
  const [firstName, setFirstName] = useState(guardian.firstName);
  const [lastName, setLastName] = useState(guardian.lastName);
  const [email, setEmail] = useState(guardian.email);
  const [phone, setPhone] = useState(guardian.phone ?? '');
  const edit = useEditGuardianMutation(organisationId, registrationId);

  const isDirty =
    firstName !== guardian.firstName ||
    lastName !== guardian.lastName ||
    email !== guardian.email ||
    phone !== (guardian.phone ?? '');

  const label = t('edit.guardian', { number: guardian.position });

  const handleSave = () => {
    edit.mutate(
      {
        position: guardian.position,
        body: { firstName, lastName, email, phone: phone === '' ? null : phone },
      },
      { onSuccess: () => toast.success(tCommon('toast.saved'), { id: `guardian-${guardian.position}` }) },
    );
  };

  const handleDiscard = () => {
    setFirstName(guardian.firstName);
    setLastName(guardian.lastName);
    setEmail(guardian.email);
    setPhone(guardian.phone ?? '');
    edit.reset();
  };

  useUnsavedEntry({
    id: `guardian-${registrationId}-${guardian.position}`,
    label,
    isDirty,
    isSaving: edit.isPending,
    onSave: handleSave,
    onDiscard: handleDiscard,
  });

  const fields = [
    { label: t('edit.firstName'), value: firstName, set: setFirstName, type: 'text' },
    { label: t('edit.lastName'), value: lastName, set: setLastName, type: 'text' },
    { label: t('edit.email'), value: email, set: setEmail, type: 'email' },
    { label: t('edit.phone'), value: phone, set: setPhone, type: 'tel' },
  ];

  return (
    <EditorTile title={label} badge={isDirty ? <Badge variant="warning">{tCommon('unsaved.badge')}</Badge> : null}>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field.label} className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
            {field.label}
            <Input type={field.type} value={field.value} onChange={(event) => field.set(event.target.value)} />
          </label>
        ))}
      </div>
      {edit.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {t('edit.failed')}
        </p>
      ) : null}
    </EditorTile>
  );
}
