import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { WebhookOperationalEventType } from '@repo/schema/webhooks';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { WEBHOOK_EVENT_GROUPS } from '@/features/organisation-settings/components/webhooks-section/webhook-event-groups.constant';

interface WebhookEventPickerProps {
  selected: readonly WebhookOperationalEventType[];
  onChange: (next: WebhookOperationalEventType[]) => void;
}

// Grouped operational event picker with per-group select-all toggle.
export function WebhookEventPicker({ selected, onChange }: WebhookEventPickerProps) {
  const { t } = useTranslation('webhooks');
  const baseId = useId();

  const toggleEvent = (eventType: WebhookOperationalEventType, checked: boolean) => {
    if (checked) {
      if (!selected.includes(eventType)) {
        onChange([...selected, eventType]);
      }

      return;
    }

    onChange(selected.filter((item) => item !== eventType));
  };

  const toggleGroup = (groupEvents: readonly WebhookOperationalEventType[], allSelected: boolean) => {
    if (allSelected) {
      const groupSet = new Set<WebhookOperationalEventType>(groupEvents);

      onChange(selected.filter((item) => !groupSet.has(item)));

      return;
    }

    const next = [...selected];

    for (const eventType of groupEvents) {
      if (!next.includes(eventType)) {
        next.push(eventType);
      }
    }

    onChange(next);
  };

  return (
    <fieldset className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-semibold text-foreground">{t('editor.eventsLabel')}</legend>
        <Badge variant="neutral">{t('eventsCount', { count: selected.length })}</Badge>
      </div>
      <FieldDescription>{t('editor.eventsHint')}</FieldDescription>

      <div className="flex flex-col gap-2.5 pt-1">
        {WEBHOOK_EVENT_GROUPS.map((group) => {
          const selectedCount = group.events.filter((item) => selected.includes(item)).length;
          const allSelected = selectedCount === group.events.length;

          return (
            <div key={group.id} className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                  {t(`eventGroups.${group.id}`)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-xs text-muted-foreground"
                  onClick={() => toggleGroup(group.events, allSelected)}
                >
                  {t(allSelected ? 'editor.eventsClearGroup' : 'editor.eventsSelectAll')}
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {group.events.map((eventType) => {
                  const id = `${baseId}-${eventType}`;

                  return (
                    <Field key={eventType} orientation="horizontal" className="items-start">
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={selected.includes(eventType)}
                        onCheckedChange={(checked) => toggleEvent(eventType, checked)}
                      />
                      <FieldLabel htmlFor={id} className="flex flex-col items-start gap-0.5 font-normal">
                        <span className="text-sm text-foreground">{t(`events.${eventType}`)}</span>
                        <code className="font-mono text-[11px] text-subtle-foreground">{eventType}</code>
                      </FieldLabel>
                    </Field>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
