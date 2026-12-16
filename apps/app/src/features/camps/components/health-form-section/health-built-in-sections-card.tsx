import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import {
  HEALTH_ATTACHMENTS_STATES,
  HEALTH_MEDICATIONS_STATES,
  type HealthAttachmentsState,
  type HealthMedicationsState,
} from '@repo/schema/health';

import { Select } from '@/components/ui/select';

interface HealthBuiltInSectionsCardProps {
  medications: HealthMedicationsState;
  attachments: HealthAttachmentsState;
  canWrite: boolean;
  onMedicationsChange: (state: HealthMedicationsState) => void;
  onAttachmentsChange: (state: HealthAttachmentsState) => void;
}

// Configurable built-in sections unique to the Health record: Medications and Medical attachments.
export function HealthBuiltInSectionsCard({
  medications,
  attachments,
  canWrite,
  onMedicationsChange,
  onAttachmentsChange,
}: HealthBuiltInSectionsCardProps) {
  const { t } = useTranslation('camps');
  const medicationsId = useId();
  const attachmentsId = useId();

  return (
    <section className="rounded-3xl border border-border bg-card px-2 pt-1.5 pb-2">
      <fieldset disabled={!canWrite} className="min-w-0">
        <legend className="float-left flex min-h-14 w-full flex-col justify-center px-3 leading-snug">
          <span className="font-display text-lg font-bold">{t('healthForm.sectionsTitle')}</span>
          <span className="text-[13px] text-muted-foreground">{t('healthForm.sectionsNote')}</span>
        </legend>
        <div className="clear-left">
          <div className="border-t border-border-subtle px-3">
            <div className="flex min-h-14 items-center gap-2.5 py-2">
              <label htmlFor={medicationsId} className="flex min-w-0 flex-1 flex-col leading-snug">
                <span className="font-medium">{t('healthForm.medications.label')}</span>
                <span className="text-[13px] text-muted-foreground">{t('healthForm.medications.description')}</span>
              </label>
              <Select
                id={medicationsId}
                variant="chip"
                disabled={!canWrite}
                value={medications}
                onValueChange={onMedicationsChange}
                options={HEALTH_MEDICATIONS_STATES.map((candidate) => ({
                  value: candidate,
                  label: t(`registrationForm.states.${candidate}`),
                }))}
              />
            </div>
          </div>
          <div className="border-t border-border-subtle px-3">
            <div className="flex min-h-14 items-center gap-2.5 py-2">
              <label htmlFor={attachmentsId} className="flex min-w-0 flex-1 flex-col leading-snug">
                <span className="font-medium">{t('healthForm.attachments.label')}</span>
                <span className="text-[13px] text-muted-foreground">{t('healthForm.attachments.description')}</span>
              </label>
              <Select
                id={attachmentsId}
                variant="chip"
                disabled={!canWrite}
                value={attachments}
                onValueChange={onAttachmentsChange}
                options={HEALTH_ATTACHMENTS_STATES.map((candidate) => ({
                  value: candidate,
                  label: t(`registrationForm.states.${candidate}`),
                }))}
              />
            </div>
          </div>
        </div>
      </fieldset>
    </section>
  );
}
