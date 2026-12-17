import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AnswerValue, FormField } from '@repo/schema/form-engine';
import {
  HEALTH_MEDICATION_MAX_COUNT,
  type AdminHealthRecordData,
  type HealthMedication,
  type HealthRecordRowStatus,
} from '@repo/schema/health';
import { errorResponseSchema } from '@repo/schema/shared';

import { StickyActionBar } from '@/components/sticky-action-bar';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RegistrationField } from '@/core/registration-form';
import { groupAdminHealthFields, healthFailureKeyOf } from '@/features/health/helpers/health-triage.helper';
import { HttpError } from '@/lib/api';

interface AdminHealthRecordEditorProps {
  record: AdminHealthRecordData;
  isSaving: boolean;
  onSave: (input: {
    version: number;
    status: HealthRecordRowStatus;
    answers: Record<string, AnswerValue>;
    medications: HealthMedication[];
  }) => Promise<void>;
  onCancel: () => void;
}

// Direct admin editor for a Participant's Health record; works on/after Turnus.startDate and on Filled records
// without reopening or sending any email.
export function AdminHealthRecordEditor({ record, isSaving, onSave, onCancel }: AdminHealthRecordEditorProps) {
  const { t } = useTranslation('health');
  const { t: tCommon } = useTranslation();
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => ({ ...record.answers }));
  const [medications, setMedications] = useState<HealthMedication[]>(() =>
    record.medications.map((med) => ({ ...med })),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);

  const groups = groupAdminHealthFields(record.definition);
  const showInsurerOther = answers.insurer === 'other';
  const sections: { key: string; title: string; fields: FormField[] }[] = [
    {
      key: 'insurerAndGp',
      title: t('record.sections.insurerAndGp'),
      fields: groups.insurerAndGp.filter((field) => field.key !== 'insurerOther' || showInsurerOther),
    },
    {
      key: 'alertsAndAllergies',
      title: t('record.sections.alertsAndAllergies'),
      fields: groups.alertsAndAllergies,
    },
    {
      key: 'healthAndNotes',
      title: t('record.sections.healthAndNotes'),
      fields: groups.healthAndNotes,
    },
    {
      key: 'custom',
      title: t('record.sections.custom'),
      fields: groups.custom,
    },
  ].filter((section) => section.fields.length > 0);

  async function submit(targetStatus: HealthRecordRowStatus) {
    setBannerError(null);
    setFieldErrors({});

    try {
      await onSave({
        version: record.version,
        status: targetStatus,
        answers,
        medications,
      });
    } catch (error) {
      if (error instanceof HttpError) {
        const parsed = errorResponseSchema.safeParse(error.details);
        const fields = parsed.success ? (parsed.data.fields ?? []) : [];

        if (fields.length > 0) {
          const mapped: Record<string, string> = {};

          for (const item of fields) {
            mapped[item.path.join('.')] = tCommon(`form.errors.${item.code}`, {
              ...item.params,
              defaultValue: t('record.failure.health_record_invalid'),
            });
          }

          setFieldErrors(mapped);
        }
      }

      setBannerError(t(`record.failure.${healthFailureKeyOf(error)}`));
    }
  }

  const isAlreadyFilled = record.status === 'filled';

  return (
    <div className="flex flex-col gap-5">
      {bannerError === null ? null : (
        <Alert variant="danger" role="alert">
          {bannerError}
        </Alert>
      )}

      {sections.map((section) => (
        <div key={section.key} className="flex flex-col gap-4 rounded-2xl border border-border-subtle bg-muted/30 p-4">
          <h4 className="font-display text-base font-bold">{section.title}</h4>
          {section.fields.map((field) => (
            <RegistrationField
              key={field.key}
              field={field}
              value={answers[field.key]}
              message={fieldErrors[`answers.${field.key}`]}
              onChange={(value) => {
                setAnswers((prev) => ({ ...prev, [field.key]: value }));
                setFieldErrors((prev) => {
                  const next = { ...prev };
                  delete next[`answers.${field.key}`];
                  return next;
                });
              }}
            />
          ))}
        </div>
      ))}

      {record.definition.medications === 'off' ? null : (
        <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-muted/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-base font-bold">{t('record.sections.medications')}</h4>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={medications.length >= HEALTH_MEDICATION_MAX_COUNT}
              onClick={() =>
                setMedications((prev) => [...prev, { name: '', dosage: '', purpose: null, selfAdminister: false }])
              }
            >
              <PlusIcon aria-hidden="true" className="size-4" />
              {t('record.medications.add')}
            </Button>
          </div>
          {fieldErrors.medications === undefined ? null : <FieldError>{fieldErrors.medications}</FieldError>}
          {medications.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('record.medications.empty')}</p>
          ) : (
            <div className="flex flex-col gap-3">
              {medications.map((med, index) => (
                <div key={index} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold">{t('record.medications.itemTitle', { index: index + 1 })}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setMedications((prev) => prev.filter((_, i) => i !== index))}
                    >
                      <Trash2Icon aria-hidden="true" className="size-4" />
                      {t('record.medications.remove')}
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel>{t('record.medications.name')}</FieldLabel>
                      <Input
                        value={med.name}
                        onChange={(event) =>
                          setMedications((prev) =>
                            prev.map((row, i) => (i === index ? { ...row, name: event.target.value } : row)),
                          )
                        }
                      />
                      <FieldError>{fieldErrors[`medications.${index}.name`]}</FieldError>
                    </Field>
                    <Field>
                      <FieldLabel>{t('record.medications.dosage')}</FieldLabel>
                      <Input
                        value={med.dosage}
                        onChange={(event) =>
                          setMedications((prev) =>
                            prev.map((row, i) => (i === index ? { ...row, dosage: event.target.value } : row)),
                          )
                        }
                      />
                      <FieldError>{fieldErrors[`medications.${index}.dosage`]}</FieldError>
                    </Field>
                  </div>
                  <Field>
                    <FieldLabel>{t('record.medications.purpose')}</FieldLabel>
                    <Input
                      value={med.purpose ?? ''}
                      onChange={(event) =>
                        setMedications((prev) =>
                          prev.map((row, i) =>
                            i === index
                              ? { ...row, purpose: event.target.value === '' ? null : event.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                    <FieldError>{fieldErrors[`medications.${index}.purpose`]}</FieldError>
                  </Field>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
                    <Checkbox
                      checked={med.selfAdminister}
                      onCheckedChange={(checked) =>
                        setMedications((prev) =>
                          prev.map((row, i) => (i === index ? { ...row, selfAdminister: checked } : row)),
                        )
                      }
                    />
                    <span>{t('record.medications.selfAdminister')}</span>
                  </label>
                </div>
              ))}
            </div>
          )}
          {medications.length >= HEALTH_MEDICATION_MAX_COUNT ? (
            <p className="text-xs text-muted-foreground">
              {t('record.medications.limitReached', { max: HEALTH_MEDICATION_MAX_COUNT })}
            </p>
          ) : null}
        </div>
      )}

      <StickyActionBar className="flex-wrap justify-end gap-2 shadow-float sm:bottom-3">
        <Button type="button" variant="outline" disabled={isSaving} onClick={onCancel}>
          {t('record.actions.cancelEdit')}
        </Button>
        {isAlreadyFilled ? (
          <Button type="button" variant="default" disabled={isSaving} onClick={() => void submit('filled')}>
            {isSaving ? t('record.editor.saving') : t('record.editor.saveChanges')}
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" disabled={isSaving} onClick={() => void submit('in_progress')}>
              {isSaving ? t('record.editor.saving') : t('record.editor.saveDraft')}
            </Button>
            <Button type="button" variant="default" disabled={isSaving} onClick={() => void submit('filled')}>
              {isSaving ? t('record.editor.saving') : t('record.editor.saveFilled')}
            </Button>
          </>
        )}
      </StickyActionBar>
    </div>
  );
}
