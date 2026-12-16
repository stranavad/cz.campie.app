import { useTranslation } from 'react-i18next';

import { REGISTRATION_FIELD_CATALOGUE } from '@repo/schema/camps';
import {
  FIELD_SCOPES,
  STANDARD_FIELD_STATES,
  type CampOption,
  type FormDefinition,
  type StandardFieldState,
} from '@repo/schema/form-engine';

import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';

interface WizardStandardFieldsProps {
  definition: FormDefinition;
  canWrite: boolean;
  onChange: (key: string, entry: { state: StandardFieldState; options?: CampOption[] }) => void;
}

// Compact standard fields selector (off / optional / required) for Step 4 of the Setup Wizard.
export function WizardStandardFields({ definition, canWrite, onChange }: WizardStandardFieldsProps) {
  const { t } = useTranslation('setupWizard');
  const { t: tCommon } = useTranslation();
  const catalogue = Object.entries(REGISTRATION_FIELD_CATALOGUE);

  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-5">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-display text-lg font-bold">{t('step4.standardTitle')}</h3>
        <p className="text-[13px] text-muted-foreground">{t('step4.standardNote')}</p>
      </div>
      {FIELD_SCOPES.map((scope) => (
        <div key={scope} className="flex flex-col gap-1">
          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t(`step4.scopes.${scope}`)}
          </span>
          <div className="divide-y divide-border-subtle">
            {catalogue
              .filter(([, spec]) => spec.scope === scope)
              .map(([key, spec]) => {
                const entry = definition.standard.find((field) => field.key === key);
                const state: StandardFieldState = entry?.state ?? 'off';
                const options = entry?.options ?? [];

                return (
                  <div key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="text-sm font-medium">{tCommon(spec.labelKey, key)}</span>
                    <SegmentedControl aria-label={tCommon(spec.labelKey, key)}>
                      {STANDARD_FIELD_STATES.map((candidate) => (
                        <SegmentedControlItem
                          key={candidate}
                          selected={state === candidate}
                          disabled={!canWrite}
                          onClick={() =>
                            onChange(
                              key,
                              spec.input === 'camp_choice' ? { state: candidate, options } : { state: candidate },
                            )
                          }
                        >
                          {t(`step4.states.${candidate}`)}
                        </SegmentedControlItem>
                      ))}
                    </SegmentedControl>
                  </div>
                );
              })}
          </div>
        </div>
      ))}
    </section>
  );
}
