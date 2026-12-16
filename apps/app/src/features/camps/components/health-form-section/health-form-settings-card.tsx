import { LockIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

interface HealthFormSettingsCardProps {
  completeByDaysInput: string;
  canWrite: boolean;
  onChange: (value: string) => void;
}

// Camp-wide Health record settings shown beside the builder when no custom question is selected.
export function HealthFormSettingsCard({ completeByDaysInput, canWrite, onChange }: HealthFormSettingsCardProps) {
  const { t } = useTranslation('camps');
  const id = useId();

  return (
    <Card>
      <CardTitle>{t('healthForm.settingsTitle')}</CardTitle>
      <Field>
        <FieldLabel htmlFor={id}>{t('healthForm.completeByDaysLabel')}</FieldLabel>
        <Input
          id={id}
          type="number"
          min={0}
          max={365}
          step={1}
          inputMode="numeric"
          placeholder={t('healthForm.completeByDaysPlaceholder')}
          disabled={!canWrite}
          value={completeByDaysInput}
          onChange={(event) => onChange(event.target.value)}
        />
        <FieldDescription>{t('healthForm.completeByDaysHint')}</FieldDescription>
      </Field>
      <div className="flex items-start gap-2.5 rounded-2xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">
        <LockIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>{t('healthForm.lockExplanation')}</p>
      </div>
      <CardDescription>{t('registrationForm.pickField')}</CardDescription>
    </Card>
  );
}
