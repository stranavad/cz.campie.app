import { useTranslation } from 'react-i18next';

import type { GuardianEdit } from '@repo/schema/portal';
import { czechDate } from '@repo/schema/shared';

import { StickyActionBar } from '@/components/sticky-action-bar';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { AddGuardianCard } from '@/features/portal/components/edit/add-guardian-card';
import { GuardianCard } from '@/features/portal/components/edit/guardian-card';
import { NewFieldsCard } from '@/features/portal/components/edit/new-fields-card';
import { RemovedAnswers } from '@/features/portal/components/edit/removed-answers';
import { useEditForm } from '@/features/portal/components/edit/use-edit-form.hook';
import { StatusMessage } from '@/features/portal/components/shared/status-message';
import { cn } from '@/lib/utils';

interface EditFormProps {
  registrationId: string;
  edit: GuardianEdit;
}

// The guardians' contacts and the new questions, saved together from the bar at the bottom; a second
// guardian is added on their own.
export function EditForm({ registrationId, edit }: EditFormProps) {
  const { t } = useTranslation('portal');
  const form = useEditForm(registrationId, edit);
  const canAddSecondGuardian = edit.editable && edit.guardians.length < 2;
  const hasTwoGuardianSlots = form.guardians.length > 1 || canAddSecondGuardian;

  return (
    <>
      {edit.editable ? (
        edit.lockDate === null ? null : (
          <p className="rounded-2xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">
            {t('edit.until', { date: czechDate(edit.lockDate) })}
          </p>
        )
      ) : (
        <Alert variant="warning">
          <output>{t('edit.readOnly')}</output>
        </Alert>
      )}
      <div
        className={cn(
          'grid grid-cols-1 items-start gap-4',
          hasTwoGuardianSlots ? 'lg:grid-cols-2 lg:gap-5' : 'max-w-2xl',
        )}
      >
        {form.guardians.map(({ guardian, draft }) => (
          <GuardianCard
            key={guardian.position}
            guardian={guardian}
            draft={draft}
            editable={edit.editable}
            contactFailure={form.failureAt(`contact-${guardian.position}`)}
            emailFailure={form.failureAt(`email-${guardian.position}`)}
            onChange={(next) => form.change(guardian.position, next)}
          />
        ))}
        {canAddSecondGuardian ? <AddGuardianCard registrationId={registrationId} /> : null}
      </div>
      <NewFieldsCard edit={edit} fields={form.fields} failure={form.failureAt('fields')} />
      <RemovedAnswers removed={edit.removed} />
      {edit.editable ? (
        <StickyActionBar className="mt-3 flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            {form.hasFailed ? <StatusMessage tone="danger">{t('edit.partlyFailed')}</StatusMessage> : null}
            {form.isSaved ? <StatusMessage tone="success">{t('edit.saved')}</StatusMessage> : null}
          </div>
          <Button
            type="button"
            variant="brand"
            size="lg"
            className="w-full sm:ml-auto sm:w-auto"
            disabled={!form.hasChanges || form.isSaving}
            onClick={() => void form.save()}
          >
            {t('edit.save')}
          </Button>
        </StickyActionBar>
      ) : null}
    </>
  );
}
