import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { HEALTH_MEDICATION_MAX_COUNT, type HealthMedicationsState } from '@repo/schema/health';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ChoiceChips } from '@/core/registration-form';
import type { MedicationDraft } from '@/features/portal/components/health-record/health-record.helper';

interface HealthRecordMedicationsProps {
  state: HealthMedicationsState;
  medications: readonly MedicationDraft[];
  sectionError: string | null;
  errorOf: (path: string) => string | null;
  onAdd: () => void;
  onUpdate: (index: number, patch: Partial<MedicationDraft>) => void;
  onRemove: (index: number) => void;
}

// Editable medications list with inline validation per row; incomplete rows are flagged, never dropped.
export function HealthRecordMedications({
  state,
  medications,
  sectionError,
  errorOf,
  onAdd,
  onUpdate,
  onRemove,
}: HealthRecordMedicationsProps) {
  const { t } = useTranslation('portal');
  const baseId = useId();

  if (state === 'off') {
    return null;
  }

  const limitReached = medications.length >= HEALTH_MEDICATION_MAX_COUNT;

  return (
    <Card className="flex flex-col gap-4 p-4.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-heading">{t('healthRecord.sections.medications')}</h2>
        {state === 'required' ? <Badge variant="brand">{t('consents.required')}</Badge> : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {state === 'required' ? t('healthRecord.medications.requiredNote') : t('healthRecord.medications.intro')}
      </p>
      {sectionError === null ? null : <FieldError>{sectionError}</FieldError>}
      {medications.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('healthRecord.medications.empty')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {medications.map((medication, index) => {
            const nameError = errorOf(`medications.${index}.name`);
            const dosageError = errorOf(`medications.${index}.dosage`);
            const purposeError = errorOf(`medications.${index}.purpose`);

            return (
              <div
                key={`${baseId}-${index}`}
                className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-muted/40 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">
                    {t('healthRecord.medications.itemTitle', { index: index + 1 })}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onRemove(index)}
                    aria-label={t('healthRecord.medications.remove')}
                  >
                    <Trash2Icon aria-hidden="true" />
                    {t('healthRecord.medications.remove')}
                  </Button>
                </div>
                <Field>
                  <FieldLabel htmlFor={`${baseId}-name-${index}`}>{t('healthRecord.medications.name')}</FieldLabel>
                  <Input
                    id={`${baseId}-name-${index}`}
                    value={medication.name}
                    placeholder={t('healthRecord.medications.namePlaceholder')}
                    aria-invalid={nameError !== null || undefined}
                    onChange={(event) => onUpdate(index, { name: event.target.value })}
                  />
                  {nameError === null ? null : <FieldError>{nameError}</FieldError>}
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${baseId}-dosage-${index}`}>{t('healthRecord.medications.dosage')}</FieldLabel>
                  <Input
                    id={`${baseId}-dosage-${index}`}
                    value={medication.dosage}
                    placeholder={t('healthRecord.medications.dosagePlaceholder')}
                    aria-invalid={dosageError !== null || undefined}
                    onChange={(event) => onUpdate(index, { dosage: event.target.value })}
                  />
                  {dosageError === null ? null : <FieldError>{dosageError}</FieldError>}
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${baseId}-purpose-${index}`}>
                    {t('healthRecord.medications.purpose')}
                  </FieldLabel>
                  <Input
                    id={`${baseId}-purpose-${index}`}
                    value={medication.purpose}
                    placeholder={t('healthRecord.medications.purposePlaceholder')}
                    aria-invalid={purposeError !== null || undefined}
                    onChange={(event) => onUpdate(index, { purpose: event.target.value })}
                  />
                  {purposeError === null ? null : <FieldError>{purposeError}</FieldError>}
                </Field>
                <ChoiceChips
                  caption={t('healthRecord.medications.administration')}
                  multiple={false}
                  choices={[
                    {
                      id: 'medics',
                      label: t('healthRecord.medications.medicsAdminister'),
                      checked: !medication.selfAdminister,
                      pick: () => onUpdate(index, { selfAdminister: false }),
                      clear: null,
                    },
                    {
                      id: 'self',
                      label: t('healthRecord.medications.selfAdminister'),
                      checked: medication.selfAdminister,
                      pick: () => onUpdate(index, { selfAdminister: true }),
                      clear: null,
                    },
                  ]}
                />
              </div>
            );
          })}
        </div>
      )}
      {limitReached ? (
        <p className="text-sm text-muted-foreground">
          {t('healthRecord.medications.limitReached', { max: HEALTH_MEDICATION_MAX_COUNT })}
        </p>
      ) : (
        <Button type="button" variant="dashed" onClick={onAdd} className="w-full">
          <PlusIcon aria-hidden="true" />
          {t('healthRecord.medications.add')}
        </Button>
      )}
    </Card>
  );
}
