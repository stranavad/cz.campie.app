import { CheckIcon, Code2Icon, CopyIcon, ShieldCheckIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  buildWebhookSamplePayload,
  generateWebhookTypeScriptTypes,
  WEBHOOK_OPERATIONAL_EVENT_TYPES,
  type WebhookEventType,
  type WebhookOperationalEventType,
  type WebhookPayloadLevel,
} from '@repo/schema/webhooks';

import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';

interface WebhookPayloadPreviewProps {
  events: readonly WebhookOperationalEventType[];
  payloadLevel: WebhookPayloadLevel;
  includeDownloadUrls: boolean;
}

type PreviewTab = 'json' | 'ts';

// Live JSON sample + TypeScript interface preview backed directly by @repo/schema/webhooks generators.
export function WebhookPayloadPreview({ events, payloadLevel, includeDownloadUrls }: WebhookPayloadPreviewProps) {
  const { t } = useTranslation('webhooks');
  const eventSelectId = useId();
  const [tab, setTab] = useState<PreviewTab>('json');
  const [pickedEvent, setPickedEvent] = useState<WebhookEventType | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const availableEvents: readonly WebhookEventType[] = events.length > 0 ? events : WEBHOOK_OPERATIONAL_EVENT_TYPES;
  const activeEvent: WebhookEventType =
    pickedEvent !== null && availableEvents.includes(pickedEvent)
      ? pickedEvent
      : (availableEvents[0] ?? 'registration.created');

  const effectiveDownloadUrls = payloadLevel === 'minimal' ? false : includeDownloadUrls;
  const currentKey = `${tab}:${activeEvent}:${payloadLevel}:${String(effectiveDownloadUrls)}:${events.join(',')}`;
  const copied = copiedKey === currentKey;

  const jsonText = JSON.stringify(buildWebhookSamplePayload(activeEvent, payloadLevel, effectiveDownloadUrls), null, 2);
  const tsEvents: readonly WebhookEventType[] = events.length > 0 ? events : [activeEvent];
  const tsText = generateWebhookTypeScriptTypes(tsEvents, payloadLevel, effectiveDownloadUrls);
  const content = tab === 'json' ? jsonText : tsText;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(currentKey);

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }

      timerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
        timerRef.current = null;
      }, 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Code2Icon aria-hidden="true" className="size-4 text-muted-foreground" />
          <h3 className="text-sm font-bold text-foreground">{t('preview.title')}</h3>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy()}>
          {copied ? (
            <>
              <CheckIcon aria-hidden="true" className="size-3.5" />
              {t('preview.copied')}
            </>
          ) : (
            <>
              <CopyIcon aria-hidden="true" className="size-3.5" />
              {t('preview.copy')}
            </>
          )}
        </Button>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <SegmentedControl aria-label={t('preview.tabsLabel')} className="self-start">
          <SegmentedControlItem selected={tab === 'json'} onClick={() => setTab('json')}>
            {t('preview.tabJson')}
          </SegmentedControlItem>
          <SegmentedControlItem selected={tab === 'ts'} onClick={() => setTab('ts')}>
            {t('preview.tabTs')}
          </SegmentedControlItem>
        </SegmentedControl>

        {tab === 'json' ? (
          <Field className="min-w-0 flex-1 sm:max-w-60">
            <FieldLabel htmlFor={eventSelectId} className="sr-only">
              {t('preview.eventLabel')}
            </FieldLabel>
            <Select
              id={eventSelectId}
              variant="chip"
              value={activeEvent}
              onValueChange={setPickedEvent}
              options={availableEvents.map((eventType) => ({
                value: eventType,
                label: t(`events.${eventType}`),
              }))}
            />
          </Field>
        ) : null}
      </div>

      <pre className="max-h-96 overflow-auto rounded-2xl border border-border bg-card p-3.5 font-mono text-xs leading-relaxed text-foreground">
        <code>{content}</code>
      </pre>

      <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-card/70 px-3 py-2.5 text-xs text-muted-foreground">
        <ShieldCheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-subtle-foreground" />
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold text-foreground">{t('preview.signatureNoteTitle')}</span>
          <span>{t('preview.signatureNoteBody')}</span>
        </div>
      </div>
    </div>
  );
}
