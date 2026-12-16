import { PaperclipIcon, PillIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AnswerValue } from '@repo/schema/form-engine';
import {
  HEALTH_ATTACHMENT_MAX_COUNT,
  HEALTH_MEDICATION_MAX_COUNT,
  healthFormFields,
  type HealthFormDefinition,
} from '@repo/schema/health';

import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RegistrationField } from '@/core/registration-form';

interface HealthFormPreviewProps {
  definition: HealthFormDefinition;
}

interface PreviewMedication {
  id: number;
  name: string;
  dosage: string;
  purpose: string;
  selfAdminister: boolean;
}

// Guardian preview of the Health record draft: enabled standard & custom fields, Medications, and Attachments.
// Nothing entered here is saved.
export function HealthFormPreview({ definition }: HealthFormPreviewProps) {
  const { t } = useTranslation('camps');
  const { t: tCommon } = useTranslation();
  const baseId = useId();
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [medications, setMedications] = useState<PreviewMedication[]>([]);
  const [nextMedicationId, setNextMedicationId] = useState(1);

  const fields = healthFormFields(definition)
    .filter((field) => field.key !== 'insurerOther' || answers.insurer === 'other')
    .map((field) => (field.key === 'insurerOther' ? { ...field, required: true } : field));

  const setAnswer = (key: string, value: AnswerValue) => {
    if (key === 'insurer' && value !== 'other') {
      const { insurerOther: _, ...rest } = answers;
      setAnswers({ ...rest, insurer: value });

      return;
    }

    setAnswers({ ...answers, [key]: value });
  };

  const addMedication = () => {
    if (medications.length >= HEALTH_MEDICATION_MAX_COUNT) {
      return;
    }

    setMedications([
      ...medications,
      { id: nextMedicationId, name: '', dosage: '', purpose: '', selfAdminister: false },
    ]);
    setNextMedicationId(nextMedicationId + 1);
  };

  const updateMedication = (id: number, patch: Partial<PreviewMedication>) => {
    setMedications(medications.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeMedication = (id: number) => {
    setMedications(medications.filter((item) => item.id !== id));
  };

  return (
    <Card aria-label={t('healthForm.previewTitle')} className="border-dashed border-input">
      <div className="flex flex-col gap-1">
        <CardTitle>{t('healthForm.previewTitle')}</CardTitle>
        <CardDescription>{t('healthForm.previewNote')}</CardDescription>
      </div>
      <div className="flex max-w-xl flex-col gap-5">
        {fields.map((field) => (
          <RegistrationField
            key={field.key}
            field={field}
            value={answers[field.key]}
            onChange={(value) => setAnswer(field.key, value)}
          />
        ))}
        {definition.medications !== 'off' ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle p-4">
            <div className="flex items-center gap-2">
              <PillIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              <h3 className="font-display text-base font-bold">
                {definition.medications === 'required'
                  ? t('healthForm.medications.label')
                  : tCommon('form.optional', { label: t('healthForm.medications.label') })}
              </h3>
            </div>
            {medications.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('healthForm.previewMedicationsEmpty')}</p>
            ) : (
              <div className="flex flex-col gap-3">
                {medications.map((med, index) => (
                  <div key={med.id} className="flex flex-col gap-3 rounded-xl border border-border-subtle p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        {t('healthForm.previewMedicationItem', { index: index + 1 })}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t('healthForm.previewRemoveMedication')}
                        onClick={() => removeMedication(med.id)}
                      >
                        <Trash2Icon aria-hidden="true" className="size-4" />
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor={`${baseId}-med-name-${med.id}`}>
                          {t('healthForm.medicationFields.name')}
                        </FieldLabel>
                        <Input
                          id={`${baseId}-med-name-${med.id}`}
                          value={med.name}
                          onChange={(event) => updateMedication(med.id, { name: event.target.value })}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${baseId}-med-dosage-${med.id}`}>
                          {t('healthForm.medicationFields.dosage')}
                        </FieldLabel>
                        <Input
                          id={`${baseId}-med-dosage-${med.id}`}
                          value={med.dosage}
                          onChange={(event) => updateMedication(med.id, { dosage: event.target.value })}
                        />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel htmlFor={`${baseId}-med-purpose-${med.id}`}>
                        {t('healthForm.medicationFields.purpose')}
                      </FieldLabel>
                      <Input
                        id={`${baseId}-med-purpose-${med.id}`}
                        value={med.purpose}
                        onChange={(event) => updateMedication(med.id, { purpose: event.target.value })}
                      />
                    </Field>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={med.selfAdminister}
                        onCheckedChange={(checked) => updateMedication(med.id, { selfAdminister: checked === true })}
                      />
                      <span>{t('healthForm.medicationFields.selfAdminister')}</span>
                    </label>
                  </div>
                ))}
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={medications.length >= HEALTH_MEDICATION_MAX_COUNT}
              onClick={addMedication}
            >
              <PlusIcon aria-hidden="true" />
              {t('healthForm.previewAddMedication')}
            </Button>
          </div>
        ) : null}
        {definition.attachments !== 'off' ? (
          <div className="flex flex-col gap-2 rounded-2xl border border-border-subtle p-4">
            <div className="flex items-center gap-2">
              <PaperclipIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              <h3 className="font-display text-base font-bold">
                {tCommon('form.optional', { label: t('healthForm.attachments.label') })}
              </h3>
            </div>
            <p className="text-sm text-muted-foreground">
              {t('healthForm.previewAttachmentsHint', { maxCount: HEALTH_ATTACHMENT_MAX_COUNT })}
            </p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
