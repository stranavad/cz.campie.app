import { CheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { StepProgress } from '@/components/step-progress';
import { cn } from '@/lib/utils';

export type WizardStepKey = 'bankAccount' | 'campDetails' | 'turnus' | 'registrationForm' | 'launch';

export interface WizardStepItem {
  readonly number: number;
  readonly key: WizardStepKey;
  readonly done: boolean;
}

interface WizardStepBarProps {
  steps: readonly WizardStepItem[];
  currentStep: number;
  onSelect: (step: number) => void;
}

// Resumable, non-blocking 5-step bar: every step can be jumped to directly at any time.
export function WizardStepBar({ steps, currentStep, onSelect }: WizardStepBarProps) {
  const { t } = useTranslation('setupWizard');
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <nav aria-label={t('steps.nav')} className="flex flex-col gap-3 rounded-3xl border border-border bg-card p-4">
      <StepProgress
        current={currentStep}
        total={steps.length}
        label={t('steps.progress', { current: currentStep, total: steps.length, done: doneCount })}
      />
      <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {steps.map((step) => {
          const isCurrent = step.number === currentStep;

          return (
            <li key={step.key} className="min-w-0">
              <button
                type="button"
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onSelect(step.number)}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl px-2 py-2 text-left text-xs font-semibold transition-colors duration-150 sm:justify-start sm:px-3 sm:text-[13px]',
                  isCurrent
                    ? 'bg-brand-soft text-foreground ring-1 ring-brand'
                    : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                    step.done
                      ? 'bg-success text-success-foreground'
                      : isCurrent
                        ? 'bg-brand text-brand-foreground'
                        : 'bg-card text-foreground',
                  )}
                >
                  {step.done ? <CheckIcon aria-hidden="true" className="size-3.5" strokeWidth={3} /> : step.number}
                </span>
                <span className="sr-only sm:not-sr-only sm:min-w-0 sm:truncate">{t(`steps.${step.key}`)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
