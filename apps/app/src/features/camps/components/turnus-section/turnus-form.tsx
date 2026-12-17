import { useTranslation } from 'react-i18next';

import type { Turnus } from '@repo/schema/camps';

import { SettingSwitch } from '@/components/setting-switch';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FieldLegend, FieldSet } from '@/components/ui/field';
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
  const { form, failed } = useTurnusForm(organisationId, campId, { turnusId, turnus }, onSaved);
  const isEditing = turnusId !== null;

  return (
    <Card aria-label={t('turnus.editor')}>
      <div className="flex flex-wrap items-center gap-2">
        <CardTitle>{turnus?.name ?? t('turnus.new')}</CardTitle>
        {isEditing ? (
          <form.AppForm>
            <form.UnsavedBadge />
          </form.AppForm>
        ) : null}
      </div>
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
        {failed ? (
          <Alert variant="danger" role="alert">
            {t('failure')}
          </Alert>
        ) : null}
        {isEditing ? (
          <>
            {removal === null ? null : (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
                <TurnusRemoval {...removal} />
              </div>
            )}
            <form.AppForm>
              <form.UnsavedBar id={`turnus-${turnusId}`} label={turnus?.name ?? t('turnus.editor')} />
            </form.AppForm>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
            {onCancel === undefined ? null : (
              <Button type="button" variant="ghost" onClick={onCancel}>
                {t('turnus.cancel')}
              </Button>
            )}
            <form.AppForm>
              <form.SubmitButton>{t('save')}</form.SubmitButton>
            </form.AppForm>
          </div>
        )}
      </form>
    </Card>
  );
}
