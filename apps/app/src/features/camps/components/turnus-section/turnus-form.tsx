import { useTranslation } from 'react-i18next';

import type { Turnus } from '@repo/schema/camps';

import { SettingSwitch } from '@/components/setting-switch';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { SaveStatus } from '@/features/camps/components/save-status';
import { TURNUS_FORM_GROUPS } from '@/features/camps/components/turnus-section/turnus-form.constant';
import { TurnusRemoval, type TurnusRemovalProps } from '@/features/camps/components/turnus-section/turnus-removal';
import { useTurnusForm } from '@/features/camps/components/turnus-section/use-turnus-form.hook';
import { cn } from '@/lib/utils';

interface TurnusFormProps {
  organisationId: string;
  campId: string;
  // Null adds a new Turnus.
  turnusId: string | null;
  // The Turnus's saved values; null for a new one.
  turnus: Turnus | null;
  // Removing the Turnus being edited; null for a new one.
  removal: TurnusRemovalProps | null;
  onSaved: (turnusId: string) => void;
  // Present while creating a new Turnus so the admin can back out.
  onCancel?: () => void;
}

export function TurnusForm({ organisationId, campId, turnusId, turnus, removal, onSaved, onCancel }: TurnusFormProps) {
  const { t } = useTranslation('camps');
  const { form, status } = useTurnusForm(organisationId, campId, { turnusId, turnus }, onSaved);

  return (
    <Card aria-label={t('turnus.editor')}>
      <CardTitle>{turnus?.name ?? t('turnus.new')}</CardTitle>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        {TURNUS_FORM_GROUPS.map(({ legend, fields }) => (
          <FieldSet key={legend} className="min-w-0">
            <FieldLegend>{t(`turnus.groups.${legend}`)}</FieldLegend>
            <div className="grid grid-cols-1 items-start gap-x-4 gap-y-4 sm:grid-cols-2">
              {fields.map(([name, type, wide]) => (
                <div key={name} className={cn('min-w-0', wide && 'sm:col-span-2')}>
                  <form.AppField name={name}>
                    {(field) => {
                      const label = t(`turnus.fields.${name}`);
                      // The run's own dates are required; every other date may stay empty.
                      const clearable = name !== 'startDate' && name !== 'endDate';

                      if (type === 'date') {
                        return <field.DateField label={label} clearable={clearable} />;
                      }

                      if (type === 'datetime') {
                        return <field.DateTimeField label={label} clearable={clearable} />;
                      }

                      return (
                        <field.TextField
                          label={label}
                          type={type}
                          inputMode={type === 'number' ? 'numeric' : undefined}
                        />
                      );
                    }}
                  </form.AppField>
                </div>
              ))}
              {legend === 'window' ? (
                <form.AppField name="closedManually">
                  {(field) => (
                    <SettingSwitch
                      label={t('turnus.fields.closedManually')}
                      checked={field.state.value}
                      onCheckedChange={field.handleChange}
                      className="sm:col-span-2"
                    />
                  )}
                </form.AppField>
              ) : null}
            </div>
          </FieldSet>
        ))}
        {turnus === null ? null : (
          // Prices are stored on each Registration when it is submitted; a change here never reprices one.
          <p className="rounded-2xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">{t('turnus.priceNote')}</p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
          {removal === null ? <span /> : <TurnusRemoval {...removal} />}
          <div className="flex flex-wrap items-center gap-3">
            <SaveStatus status={status} />
            {onCancel === undefined ? null : (
              <Button type="button" variant="ghost" onClick={onCancel}>
                {t('turnus.cancel')}
              </Button>
            )}
            <form.AppForm>
              <form.SubmitButton>{t('save')}</form.SubmitButton>
            </form.AppForm>
          </div>
        </div>
      </form>
    </Card>
  );
}
