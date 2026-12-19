import { CopyIcon, RefreshCwIcon, RotateCcwIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import {
  HEALTH_INCIDENT_SIGNATURE_MAX,
  HEALTH_INCIDENT_TEXT_MAX,
  type HealthIncidentEntry,
  type TurnusHealthRecordItem,
} from '@repo/schema/health';
import { czechDateTime } from '@repo/schema/shared';

import { DateTimePicker } from '@/components/date-picker/date-time-picker';
import { SettingSwitch } from '@/components/setting-switch';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ClinicalSafetyHeader } from '@/features/health/components/log/clinical-safety-header';
import { ParticipantPicker } from '@/features/health/components/log/participant-picker';
import { useHealthIncidentComposer } from '@/features/health/components/log/use-health-incident-composer.hook';

interface HealthIncidentComposerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organisationId: string;
  turnusId: string;
  participants: readonly TurnusHealthRecordItem[];
  editingIncident: HealthIncidentEntry | null;
  initialParticipantId?: string | null;
  healthIncidentSharedEmailEnabled: boolean;
  onSaved?: () => void;
}

// 30-second mobile-friendly Health incident composer (create + append-only correction) with pinned
// clinical safety header, hidden-by-default Guardian sharing, sessionStorage draft mirroring and
// weak-signal retry resilience.
export function HealthIncidentComposerDialog({
  open,
  onOpenChange,
  organisationId,
  turnusId,
  participants,
  editingIncident,
  initialParticipantId = null,
  healthIncidentSharedEmailEnabled,
  onSaved,
}: HealthIncidentComposerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        {open ? (
          <HealthIncidentComposerBody
            key={editingIncident?.id ?? `create-${initialParticipantId ?? 'none'}`}
            organisationId={organisationId}
            turnusId={turnusId}
            participants={participants}
            editingIncident={editingIncident}
            initialParticipantId={initialParticipantId}
            healthIncidentSharedEmailEnabled={healthIncidentSharedEmailEnabled}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

interface HealthIncidentComposerBodyProps {
  organisationId: string;
  turnusId: string;
  participants: readonly TurnusHealthRecordItem[];
  editingIncident: HealthIncidentEntry | null;
  initialParticipantId: string | null;
  healthIncidentSharedEmailEnabled: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

function HealthIncidentComposerBody({
  organisationId,
  turnusId,
  participants,
  editingIncident,
  initialParticipantId,
  healthIncidentSharedEmailEnabled,
  onClose,
  onSaved,
}: HealthIncidentComposerBodyProps) {
  const { t } = useTranslation('health');
  const occurredAtId = useId();
  const descriptionId = useId();
  const procedureId = useId();
  const signatureId = useId();
  const guardianDescriptionId = useId();
  const notifyId = useId();

  const composer = useHealthIncidentComposer({
    organisationId,
    turnusId,
    editingIncident,
    initialParticipantId,
    healthIncidentSharedEmailEnabled,
    onSuccess: () => {
      onSaved?.();
      onClose();
    },
  });

  const isEditing = editingIncident !== null;
  const selectedSummary =
    composer.participantId === null
      ? null
      : (participants.find((item) => item.participantId === composer.participantId) ?? null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void composer.submit();
      }}
    >
      <div className="flex flex-col gap-1">
        <DialogTitle>{isEditing ? t('log.composer.correctTitle') : t('log.composer.createTitle')}</DialogTitle>
        <DialogDescription>
          {isEditing ? t('log.composer.correctHint') : t('log.composer.createHint')}
        </DialogDescription>
      </div>

      {composer.draftRestored ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-muted/60 px-3.5 py-2 text-xs text-muted-foreground">
          <span>{t('log.composer.draftRestored')}</span>
          <Button type="button" variant="ghost" size="sm" onClick={composer.discardDraft}>
            <RotateCcwIcon aria-hidden="true" className="size-3.5" />
            {t('log.composer.discardDraft')}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{t('log.composer.participantLabel')}</span>
        {isEditing ? (
          <div className="rounded-2xl border border-border bg-muted/50 px-3.5 py-2.5 text-sm font-bold">
            {editingIncident.participantLastName} {editingIncident.participantFirstName}
            {editingIncident.oddil === null ? null : (
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                {t('oddilTag', { oddil: editingIncident.oddil.name })}
              </span>
            )}
          </div>
        ) : (
          <ParticipantPicker
            participants={participants}
            selectedId={composer.participantId}
            disabled={composer.isPending}
            onSelect={composer.selectParticipant}
          />
        )}
      </div>

      {composer.participantId === null ? null : (
        <div className="sticky -top-5 z-10 -mx-5 border-b border-border-subtle bg-card px-5 py-2 sm:-top-6 sm:-mx-6 sm:px-6">
          <ClinicalSafetyHeader
            organisationId={organisationId}
            participantId={composer.participantId}
            summary={selectedSummary}
          />
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={occurredAtId}>{t('log.fields.occurredAt')}</FieldLabel>
          <DateTimePicker
            id={occurredAtId}
            value={composer.form.occurredAt}
            disabled={composer.isPending}
            onChange={(value) => composer.updateForm({ occurredAt: value })}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor={signatureId}>{t('log.fields.signature')}</FieldLabel>
          <Input
            id={signatureId}
            value={composer.form.signature}
            maxLength={HEALTH_INCIDENT_SIGNATURE_MAX}
            disabled={composer.isPending}
            placeholder={t('log.composer.signaturePlaceholder')}
            onChange={(event) => composer.updateForm({ signature: event.target.value })}
          />
        </Field>
      </div>

      <Field>
        <FieldLabel htmlFor={descriptionId}>{t('log.fields.description')}</FieldLabel>
        <Textarea
          id={descriptionId}
          rows={3}
          value={composer.form.description}
          maxLength={HEALTH_INCIDENT_TEXT_MAX}
          disabled={composer.isPending}
          placeholder={t('log.composer.descriptionPlaceholder')}
          onChange={(event) => composer.updateForm({ description: event.target.value })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor={procedureId}>{t('log.fields.procedure')}</FieldLabel>
        <Textarea
          id={procedureId}
          rows={3}
          value={composer.form.procedure}
          maxLength={HEALTH_INCIDENT_TEXT_MAX}
          disabled={composer.isPending}
          placeholder={t('log.composer.procedurePlaceholder')}
          onChange={(event) => composer.updateForm({ procedure: event.target.value })}
        />
      </Field>

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/30 p-3.5">
        <SettingSwitch
          label={t('log.composer.visibleToGuardians')}
          description={t('log.composer.visibleToGuardiansHint')}
          checked={composer.form.visibleToGuardians}
          onCheckedChange={composer.toggleVisibleToGuardians}
        />

        {composer.form.visibleToGuardians ? (
          <div className="flex flex-col gap-3 border-t border-border-subtle pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldLabel htmlFor={guardianDescriptionId}>{t('log.fields.guardianDescription')}</FieldLabel>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  composer.isPending ||
                  (composer.form.description.trim() === '' && composer.form.procedure.trim() === '')
                }
                onClick={composer.copyTextToGuardianDescription}
              >
                <CopyIcon aria-hidden="true" className="size-3.5" />
                {t('log.composer.copyForGuardians')}
              </Button>
            </div>

            <Field>
              <Textarea
                id={guardianDescriptionId}
                rows={3}
                value={composer.form.guardianDescription}
                maxLength={HEALTH_INCIDENT_TEXT_MAX}
                disabled={composer.isPending}
                placeholder={t('log.composer.guardianDescriptionPlaceholder')}
                onChange={(event) => composer.updateForm({ guardianDescription: event.target.value })}
              />
              <FieldDescription>{t('log.composer.guardianPrivacyHint')}</FieldDescription>
            </Field>

            <label
              htmlFor={notifyId}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border-subtle bg-card p-3 text-sm has-disabled:cursor-not-allowed has-disabled:opacity-60"
            >
              <Checkbox
                id={notifyId}
                checked={composer.form.notifyGuardians}
                disabled={composer.isPending || !healthIncidentSharedEmailEnabled}
                onCheckedChange={(checked) => composer.updateForm({ notifyGuardians: checked === true })}
              />
              <span className="flex min-w-0 flex-col gap-0.5 leading-snug">
                <span className="font-semibold">{t('log.composer.notifyGuardians')}</span>
                <span className="text-xs text-muted-foreground">
                  {!healthIncidentSharedEmailEnabled
                    ? t('log.composer.notifyDisabledHint')
                    : editingIncident !== null && editingIncident.notifiedGuardiansAt !== null
                      ? t('log.composer.alreadyNotifiedHint', {
                          date: czechDateTime(editingIncident.notifiedGuardiansAt),
                        })
                      : t('log.composer.notifyHint')}
                </span>
              </span>
            </label>
          </div>
        ) : null}
      </div>

      {composer.validationError === null ? null : (
        <Alert variant="warning" role="alert">
          {composer.validationError}
        </Alert>
      )}

      {composer.submitError === null ? null : (
        <Alert variant="danger" role="alert" className="flex flex-wrap items-center justify-between gap-3">
          <span>{composer.submitError}</span>
          {composer.canRetry ? (
            <Button type="submit" variant="outline" size="sm" disabled={composer.isPending}>
              <RefreshCwIcon aria-hidden="true" className="size-3.5" />
              {t('log.retry')}
            </Button>
          ) : null}
        </Alert>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border-subtle pt-3">
        <Button type="button" variant="outline" disabled={composer.isPending} onClick={onClose}>
          {t('log.composer.cancel')}
        </Button>
        <Button type="submit" disabled={composer.isPending}>
          {composer.isPending
            ? t('log.composer.saving')
            : composer.canRetry
              ? t('log.retry')
              : isEditing
                ? t('log.composer.saveCorrection')
                : t('log.composer.saveCreate')}
        </Button>
      </div>
    </form>
  );
}
