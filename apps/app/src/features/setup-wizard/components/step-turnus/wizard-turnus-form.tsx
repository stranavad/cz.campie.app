import { useTranslation } from 'react-i18next';

import type { Turnus } from '@repo/schema/camps';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { useWizardTurnusForm } from '@/features/setup-wizard/components/step-turnus/use-wizard-turnus-form.hook';
import type {
  OpeningMode,
  PaymentMode,
} from '@/features/setup-wizard/components/step-turnus/wizard-turnus-form.schema';
import { cn } from '@/lib/utils';

interface WizardTurnusFormProps {
  organisationId: string;
  campId: string;
  isPendingApproval: boolean;
  editing: Turnus | null;
  template: Turnus | null;
  canCancel: boolean;
  onCancel: () => void;
  onSaved: (saved: Turnus) => void;
}

interface ChoiceTileProps {
  selected: boolean;
  title: string;
  hint: string;
  onClick: () => void;
}

function ChoiceTile({ selected, title, hint, onClick }: ChoiceTileProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex min-h-14 cursor-pointer flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-colors duration-150',
        selected ? 'border-brand bg-brand-soft text-foreground' : 'border-border bg-card hover:bg-muted/60',
      )}
    >
      <span className="font-semibold">{title}</span>
      <span className="text-[13px] text-muted-foreground">{hint}</span>
    </button>
  );
}

// Simplified Turnus editor with pre-filled depositDueDays: 14 and two plain choices for payment and opening.
export function WizardTurnusForm({
  organisationId,
  campId,
  isPendingApproval,
  editing,
  template,
  canCancel,
  onCancel,
  onSaved,
}: WizardTurnusFormProps) {
  const { t } = useTranslation('setupWizard');
  const { form, hasFailed } = useWizardTurnusForm(organisationId, campId, editing, template, onSaved);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldSet className="min-w-0">
        <FieldLegend>{t('step3.basicGroup')}</FieldLegend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <form.AppField name="name">
              {(field) => (
                <field.TextField label={t('step3.fields.name')} placeholder={t('step3.fields.namePlaceholder')} />
              )}
            </form.AppField>
          </div>
          <form.AppField name="startDate">
            {(field) => <field.DateField label={t('step3.fields.startDate')} clearable={false} />}
          </form.AppField>
          <form.AppField name="endDate">
            {(field) => <field.DateField label={t('step3.fields.endDate')} clearable={false} />}
          </form.AppField>
          <div className="sm:col-span-2">
            <form.AppField name="place">
              {(field) => (
                <field.TextField label={t('step3.fields.place')} placeholder={t('step3.fields.placePlaceholder')} />
              )}
            </form.AppField>
          </div>
          <form.AppField name="capacity">
            {(field) => <field.TextField label={t('step3.fields.capacity')} type="number" inputMode="numeric" />}
          </form.AppField>
          <div className="grid grid-cols-2 gap-3">
            <form.AppField name="minAge">
              {(field) => <field.TextField label={t('step3.fields.minAge')} type="number" inputMode="numeric" />}
            </form.AppField>
            <form.AppField name="maxAge">
              {(field) => <field.TextField label={t('step3.fields.maxAge')} type="number" inputMode="numeric" />}
            </form.AppField>
          </div>
        </div>
      </FieldSet>

      <FieldSet className="min-w-0">
        <FieldLegend>{t('step3.pricingGroup')}</FieldLegend>
        <div className="flex flex-col gap-4">
          <div className="max-w-xs">
            <form.AppField name="basePrice">
              {(field) => <field.TextField label={t('step3.fields.basePrice')} type="number" inputMode="numeric" />}
            </form.AppField>
          </div>
          <form.AppField name="paymentMode">
            {(modeField) => {
              const mode: PaymentMode = modeField.state.value;

              return (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ChoiceTile
                      selected={mode === 'full'}
                      title={t('step3.paymentModes.full')}
                      hint={t('step3.paymentModes.fullHint')}
                      onClick={() => modeField.handleChange('full')}
                    />
                    <ChoiceTile
                      selected={mode === 'deposit'}
                      title={t('step3.paymentModes.deposit')}
                      hint={t('step3.paymentModes.depositHint')}
                      onClick={() => modeField.handleChange('deposit')}
                    />
                  </div>
                  {mode === 'deposit' ? (
                    <div className="grid grid-cols-1 gap-4 rounded-2xl bg-muted/40 p-4 sm:grid-cols-3">
                      <form.AppField name="deposit">
                        {(field) => (
                          <field.TextField label={t('step3.fields.deposit')} type="number" inputMode="numeric" />
                        )}
                      </form.AppField>
                      <form.AppField name="depositDueDays">
                        {(field) => (
                          <field.TextField label={t('step3.fields.depositDueDays')} type="number" inputMode="numeric" />
                        )}
                      </form.AppField>
                      <form.AppField name="balanceDueDate">
                        {(field) => <field.DateField label={t('step3.fields.balanceDueDate')} clearable />}
                      </form.AppField>
                    </div>
                  ) : (
                    <div className="max-w-xs">
                      <form.AppField name="balanceDueDate">
                        {(field) => <field.DateField label={t('step3.fields.fullDueDate')} clearable />}
                      </form.AppField>
                    </div>
                  )}
                </>
              );
            }}
          </form.AppField>
        </div>
      </FieldSet>

      <FieldSet className="min-w-0">
        <FieldLegend>{t('step3.openingGroup')}</FieldLegend>
        <form.AppField name="openingMode">
          {(modeField) => {
            const mode: OpeningMode = modeField.state.value;

            return (
              <div className="flex flex-col gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <ChoiceTile
                    selected={mode === 'immediate'}
                    title={t(
                      isPendingApproval
                        ? 'step3.openingModes.immediatePending'
                        : 'step3.openingModes.immediateApproved',
                    )}
                    hint={t('step3.openingModes.immediateHint')}
                    onClick={() => modeField.handleChange('immediate')}
                  />
                  <ChoiceTile
                    selected={mode === 'scheduled'}
                    title={t('step3.openingModes.scheduled')}
                    hint={t('step3.openingModes.scheduledHint')}
                    onClick={() => modeField.handleChange('scheduled')}
                  />
                </div>
                {mode === 'scheduled' ? (
                  <div className="grid grid-cols-1 gap-4 rounded-2xl bg-muted/40 p-4 sm:grid-cols-2">
                    <form.AppField name="opensAt">
                      {(field) => <field.DateTimeField label={t('step3.fields.opensAt')} clearable />}
                    </form.AppField>
                    <form.AppField name="closesAt">
                      {(field) => <field.DateTimeField label={t('step3.fields.closesAt')} clearable />}
                    </form.AppField>
                  </div>
                ) : null}
              </div>
            );
          }}
        </form.AppField>
      </FieldSet>

      {hasFailed ? (
        <Alert variant="danger" role="alert">
          {t('failure')}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-4">
        {canCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('step3.cancelEdit')}
          </Button>
        ) : null}
        <form.AppForm>
          <form.SubmitButton>{t('step3.saveTurnus')}</form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}
