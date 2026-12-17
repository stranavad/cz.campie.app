import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DEFAULT_SUPPORT_GRANT_AREAS, PERMISSION_AREAS, type PermissionArea } from '@repo/schema/admins';
import type { GrantSupportAccessBody } from '@repo/schema/organisations';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Select } from '@/components/ui/select';

const DURATIONS = [2, 24, 72, 168] as const;

interface SupportGrantFormProps {
  isGranting: boolean;
  onGrant: (body: GrantSupportAccessBody) => void;
}

// How long support may come in, which permission areas it may reach (health unchecked by default), and
// whether it may change anything.
export function SupportGrantForm({ isGranting, onGrant }: SupportGrantFormProps) {
  const { t } = useTranslation('organisationSettings');
  const [hours, setHours] = useState<number>(24);
  const [allowWrites, setAllowWrites] = useState(false);
  const [allowWebhooks, setAllowWebhooks] = useState(false);
  const [areas, setAreas] = useState<PermissionArea[]>([...DEFAULT_SUPPORT_GRANT_AREAS]);
  const durationId = useId();
  const writesId = useId();
  const webhooksId = useId();
  const areasId = useId();

  const toggleArea = (area: PermissionArea, checked: boolean) => {
    setAreas((current) =>
      checked
        ? PERMISSION_AREAS.filter((known) => known === area || current.includes(known))
        : current.filter((known) => known !== area),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <Field className="max-w-xs">
        <FieldLabel htmlFor={durationId}>{t('supportAccess.duration')}</FieldLabel>
        <Select
          id={durationId}
          value={hours}
          onValueChange={setHours}
          options={DURATIONS.map((duration) => ({
            value: duration,
            label: t('supportAccess.hours', { count: duration }),
          }))}
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t('supportAccess.areasLabel')}</legend>
        <FieldDescription>{t('supportAccess.areasHint')}</FieldDescription>
        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
          {PERMISSION_AREAS.map((area) => {
            const checkboxId = `${areasId}-${area}`;

            return (
              <Field key={area} orientation="horizontal">
                <Checkbox
                  id={checkboxId}
                  checked={areas.includes(area)}
                  onCheckedChange={(checked) => toggleArea(area, checked)}
                />
                <FieldLabel htmlFor={checkboxId} className="font-normal">
                  {t(`supportAccess.areas.${area}`)}
                </FieldLabel>
              </Field>
            );
          })}
        </div>
      </fieldset>
      <Field>
        <div className="flex items-start gap-2.5">
          <Checkbox
            id={webhooksId}
            className="mt-0.5"
            checked={allowWebhooks}
            onCheckedChange={(checked) => setAllowWebhooks(checked)}
          />
          <div className="flex flex-col gap-0.5">
            <FieldLabel htmlFor={webhooksId} className="font-normal">
              {t('supportAccess.allowWebhooks')}
            </FieldLabel>
            <FieldDescription>{t('supportAccess.allowWebhooksHint')}</FieldDescription>
          </div>
        </div>
      </Field>
      <Field orientation="horizontal">
        <Checkbox id={writesId} checked={allowWrites} onCheckedChange={(checked) => setAllowWrites(checked)} />
        <FieldLabel htmlFor={writesId} className="font-normal">
          {t('supportAccess.allowWrites')}
        </FieldLabel>
      </Field>
      <Button
        type="button"
        size="sm"
        className="self-start"
        disabled={isGranting || (areas.length === 0 && !allowWebhooks)}
        onClick={() => onGrant({ hours, allowWrites, allowWebhooks, areas })}
      >
        {t('supportAccess.grant')}
      </Button>
    </div>
  );
}
