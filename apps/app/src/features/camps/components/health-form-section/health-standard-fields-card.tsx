import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { STANDARD_FIELD_STATES, type StandardFieldState } from '@repo/schema/form-engine';
import { HEALTH_FIELD_CATALOGUE, type HealthFormDefinition } from '@repo/schema/health';

import { Select } from '@/components/ui/select';

interface HealthStandardFieldsCardProps {
  definition: HealthFormDefinition;
  canWrite: boolean;
  onChange: (key: string, state: StandardFieldState) => void;
}

interface HealthStandardFieldRowProps {
  fieldKey: string;
  labelKey: string;
  state: StandardFieldState;
  disabled?: boolean;
  onChange: (state: StandardFieldState) => void;
}

function HealthStandardFieldRow({
  fieldKey,
  labelKey,
  state,
  disabled = false,
  onChange,
}: HealthStandardFieldRowProps) {
  const { t } = useTranslation('camps');
  const { t: tCommon } = useTranslation();
  const id = useId();

  return (
    <div className="border-t border-border-subtle px-3">
      <div className="flex min-h-13 items-center gap-2.5 py-1.5">
        <label htmlFor={id} className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className="font-medium">{tCommon(labelKey, fieldKey)}</span>
          <span className="text-[13px] text-muted-foreground">{t('registrationForm.sensitivity.health')}</span>
        </label>
        <Select
          id={id}
          variant="chip"
          disabled={disabled}
          value={state}
          onValueChange={onChange}
          options={STANDARD_FIELD_STATES.map((candidate) => ({
            value: candidate,
            label: t(`registrationForm.states.${candidate}`),
          }))}
        />
      </div>
    </div>
  );
}

// Domino's standard Health record fields, each configurable as off, optional or required.
export function HealthStandardFieldsCard({ definition, canWrite, onChange }: HealthStandardFieldsCardProps) {
  const { t } = useTranslation('camps');
  const catalogue = Object.entries(HEALTH_FIELD_CATALOGUE);
  const insurerOff = (definition.standard.find((field) => field.key === 'insurer')?.state ?? 'off') === 'off';

  return (
    <section className="rounded-3xl border border-border bg-card px-2 pt-1.5 pb-2">
      <fieldset disabled={!canWrite} className="min-w-0">
        <legend className="float-left flex min-h-14 w-full flex-col justify-center px-3 leading-snug">
          <span className="font-display text-lg font-bold">{t('healthForm.standardTitle')}</span>
          <span className="text-[13px] text-muted-foreground">{t('healthForm.standardNote')}</span>
        </legend>
        <div className="clear-left">
          {catalogue.map(([key, spec]) => {
            const entry = definition.standard.find((field) => field.key === key);

            return (
              <HealthStandardFieldRow
                key={key}
                fieldKey={key}
                labelKey={spec.labelKey}
                state={entry?.state ?? 'off'}
                disabled={!canWrite || (key === 'insurerOther' && insurerOff)}
                onChange={(next) => onChange(key, next)}
              />
            );
          })}
        </div>
      </fieldset>
    </section>
  );
}
