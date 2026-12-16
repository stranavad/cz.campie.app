import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { CustomField } from '@repo/schema/form-engine';

import { SettingSwitch } from '@/components/setting-switch';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { OptionsEditor } from '@/features/camps/components/registration-form-section/options-editor';

interface HealthCustomFieldEditorProps {
  field: CustomField;
  canWrite: boolean;
  onChange: (field: CustomField) => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
  onDone: () => void;
}

function revealOnMount(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest' });
}

// Editor for one custom Health record question: always health data, per Participant, and without surcharges.
export function HealthCustomFieldEditor({
  field,
  canWrite,
  onChange,
  onRemove,
  onMove,
  onDone,
}: HealthCustomFieldEditorProps) {
  const { t } = useTranslation('camps');
  const id = useId();

  return (
    <Card ref={revealOnMount} aria-label={t('registrationForm.editorTitle')} className="scroll-mt-4">
      <CardHeader className="items-center">
        <CardTitle>{t('registrationForm.editorTitle')}</CardTitle>
        <Badge>{t(`registrationForm.types.${field.type}`)}</Badge>
      </CardHeader>
      <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-4">
        <Field>
          <FieldLabel htmlFor={`${id}-label`}>{t('registrationForm.label')}</FieldLabel>
          <Input
            id={`${id}-label`}
            value={field.label}
            onChange={(event) => onChange({ ...field, label: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-hint`}>{t('registrationForm.hint')}</FieldLabel>
          <Input
            id={`${id}-hint`}
            value={field.hint ?? ''}
            onChange={(event) => onChange({ ...field, hint: event.target.value === '' ? null : event.target.value })}
          />
        </Field>
        {field.type === 'single_choice' || field.type === 'multiple_choice' ? (
          <OptionsEditor
            options={field.options}
            surcharges={false}
            onChange={(options) => onChange({ ...field, options })}
          />
        ) : null}
        <SettingSwitch
          label={t('registrationForm.required')}
          description={t('healthForm.customRequiredHint')}
          checked={field.required}
          onCheckedChange={(required) => onChange({ ...field, required })}
          className="border-t border-border-subtle py-2"
        />
        <p className="text-xs text-muted-foreground">{t('healthForm.customHealthNote')}</p>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-4">
        {canWrite ? (
          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="ghost" className="text-danger-foreground" onClick={onRemove}>
              {t('registrationForm.removeField')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('registrationForm.moveUp')}
              onClick={() => onMove(-1)}
            >
              <ArrowUpIcon aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('registrationForm.moveDown')}
              onClick={() => onMove(1)}
            >
              <ArrowDownIcon aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <span />
        )}
        <Button type="button" onClick={onDone}>
          {t('registrationForm.done')}
        </Button>
      </div>
    </Card>
  );
}
