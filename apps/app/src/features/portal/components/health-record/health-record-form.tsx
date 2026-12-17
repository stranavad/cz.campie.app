import { CopyIcon, RotateCcwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { FormField } from '@repo/schema/form-engine';
import type { GuardianParticipantHealthRecord } from '@repo/schema/health';

import { StickyActionBar } from '@/components/sticky-action-bar';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RegistrationField } from '@/core/registration-form';
import { HealthRecordAttachments } from '@/features/portal/components/health-record/health-record-attachments';
import { HealthRecordMedications } from '@/features/portal/components/health-record/health-record-medications';
import { groupHealthFields } from '@/features/portal/components/health-record/health-record.helper';
import { useHealthRecordForm } from '@/features/portal/components/health-record/use-health-record-form.hook';
import { StatusMessage } from '@/features/portal/components/shared/status-message';

interface HealthRecordFormProps {
  registrationId: string;
  record: GuardianParticipantHealthRecord;
  copyableSiblings: readonly GuardianParticipantHealthRecord[];
  onReload: () => Promise<GuardianParticipantHealthRecord | undefined>;
}

// Editable Guardian Health record form: grouped sections, 1-click sibling copy helper, medications, encrypted
// attachments, explicit draft save vs complete, conflict recovery and unsaved-changes leave guard.
export function HealthRecordForm({ registrationId, record, copyableSiblings, onReload }: HealthRecordFormProps) {
  const { t } = useTranslation('portal');
  const { t: tCommon } = useTranslation();
  const form = useHealthRecordForm(registrationId, record, onReload);
  const groups = groupHealthFields(record.definition);
  const showInsurerOther = form.answers.insurer === 'other';
  const sections: { key: string; title: string; fields: FormField[] }[] = [
    {
      key: 'insurerAndGp',
      title: t('healthRecord.sections.insurerAndGp'),
      fields: groups.insurerAndGp.filter((field) => field.key !== 'insurerOther' || showInsurerOther),
    },
    {
      key: 'alertsAndAllergies',
      title: t('healthRecord.sections.alertsAndAllergies'),
      fields: groups.alertsAndAllergies,
    },
    {
      key: 'healthAndNotes',
      title: t('healthRecord.sections.healthAndNotes'),
      fields: groups.healthAndNotes,
    },
    {
      key: 'custom',
      title: t('healthRecord.sections.custom'),
      fields: groups.custom,
    },
  ].filter((section) => section.fields.length > 0);

  const hasSideRail =
    record.definition.medications !== 'off' || record.definition.attachments !== 'off' || record.attachments.length > 0;

  return (
    <div className="flex flex-col gap-4">
      {form.restoredFromStorage ? (
        <Alert variant="info" className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('healthRecord.restoredDraft')}</span>
          <Button type="button" variant="outline" size="sm" onClick={form.discardLocalDraft}>
            <RotateCcwIcon aria-hidden="true" />
            {t('healthRecord.discardDraft')}
          </Button>
        </Alert>
      ) : null}

      {form.conflict ? (
        <Alert variant="danger" role="alert" className="flex flex-col gap-3">
          <span>{t('healthRecord.conflict.message')}</span>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={form.reloadLatest}>
              {t('healthRecord.conflict.reload')}
            </Button>
            <Button type="button" variant="brand" size="sm" onClick={form.keepMineOnLatest}>
              {t('healthRecord.conflict.keepMine')}
            </Button>
          </div>
        </Alert>
      ) : null}

      {copyableSiblings.length === 0 ? null : (
        <div className="flex flex-wrap gap-2">
          {copyableSiblings.map((sibling) => (
            <Button
              key={sibling.participantId}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => form.copyFromSibling(sibling)}
            >
              <CopyIcon aria-hidden="true" />
              {t('healthRecord.copySibling', { sibling: sibling.firstName })}
            </Button>
          ))}
        </div>
      )}

      <div
        className={
          hasSideRail
            ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] lg:gap-6'
            : 'flex max-w-3xl flex-col gap-4'
        }
      >
        <div className="flex min-w-0 flex-col gap-4">
          {sections.map((section) => (
            <Card key={section.key} className="flex flex-col gap-4 p-4.5 sm:p-5">
              <h2 className="text-heading">{section.title}</h2>
              <div
                className={
                  section.key === 'insurerAndGp' && section.fields.length > 1
                    ? 'grid grid-cols-1 items-start gap-4 md:grid-cols-2'
                    : 'flex flex-col gap-4'
                }
              >
                {section.fields.map((field) => (
                  <RegistrationField
                    key={field.key}
                    field={field}
                    value={form.answers[field.key]}
                    message={form.errorOf(`answers.${field.key}`)}
                    onChange={(value) => form.setAnswer(field.key, value)}
                  />
                ))}
              </div>
            </Card>
          ))}
        </div>

        {hasSideRail ? (
          <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
            <HealthRecordMedications
              state={record.definition.medications}
              medications={form.medications}
              sectionError={form.errorOf('medications')}
              errorOf={form.errorOf}
              onAdd={form.addMedication}
              onUpdate={form.updateMedication}
              onRemove={form.removeMedication}
            />

            <HealthRecordAttachments
              registrationId={registrationId}
              participantId={record.participantId}
              state={record.definition.attachments}
              attachments={record.attachments}
              readOnly={false}
            />
          </aside>
        ) : null}
      </div>

      {form.statusMessage === null ? null : (
        <StatusMessage tone={form.statusMessage.tone}>{form.statusMessage.text}</StatusMessage>
      )}

      <StickyActionBar className="flex-wrap justify-between shadow-float sm:bottom-3">
        {form.dirty ? (
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <span
              aria-hidden="true"
              className="flex size-5 shrink-0 items-center justify-center rounded-full bg-warning"
            >
              <span className="size-2 rounded-full bg-warning-foreground" />
            </span>
            <span>{tCommon('unsaved.title')}</span>
          </div>
        ) : (
          <span />
        )}
        <div className="flex flex-1 flex-wrap justify-end gap-2 sm:flex-none">
          {record.status === 'filled' ? (
            <Button
              type="button"
              variant="brand"
              disabled={form.busy || !form.dirty}
              onClick={form.saveDraft}
              className="w-full sm:w-auto"
            >
              {form.savingDraft ? t('healthRecord.actions.savingDraft') : t('healthRecord.actions.saveChanges')}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={form.busy}
                onClick={form.saveDraft}
                className="flex-1 sm:flex-none"
              >
                {form.savingDraft ? t('healthRecord.actions.savingDraft') : t('healthRecord.actions.saveDraft')}
              </Button>
              <Button
                type="button"
                variant="brand"
                disabled={form.busy}
                onClick={form.complete}
                className="flex-1 sm:flex-none"
              >
                {form.completing ? t('healthRecord.actions.completing') : t('healthRecord.actions.complete')}
              </Button>
            </>
          )}
        </div>
      </StickyActionBar>

      <Dialog open={form.blocker.status === 'blocked'} onOpenChange={(open) => !open && form.blocker.reset?.()}>
        <DialogContent>
          <DialogTitle>{t('healthRecord.leaveDialog.title')}</DialogTitle>
          <DialogDescription>{t('healthRecord.leaveDialog.description')}</DialogDescription>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => form.blocker.reset?.()}>
              {t('healthRecord.leaveDialog.stay')}
            </Button>
            <Button type="button" variant="brand" onClick={() => form.blocker.proceed?.()}>
              {t('healthRecord.leaveDialog.leave')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
