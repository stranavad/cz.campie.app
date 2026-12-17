import { ShieldAlertIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { WEBHOOK_PAYLOAD_LEVELS, type WebhookPayloadLevel } from '@repo/schema/webhooks';

import { SettingSwitch } from '@/components/setting-switch';
import { Alert, AlertContent, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { cn } from '@/lib/utils';

interface WebhookPayloadLevelPickerProps {
  payloadLevel: WebhookPayloadLevel;
  canUseFull: boolean;
  editingFullWithoutHealth: boolean;
  includeDownloadUrls: boolean;
  requiresExternalTransferAck: boolean;
  acknowledgeExternalTransfer: boolean;
  onPayloadLevelChange: (level: WebhookPayloadLevel) => void;
  onIncludeDownloadUrlsChange: (checked: boolean) => void;
  onAcknowledgeChange: (checked: boolean) => void;
}

// Payload sensitivity radio cards + independent 15-min download URLs switch + mandatory Czech GDPR warning.
export function WebhookPayloadLevelPicker({
  payloadLevel,
  canUseFull,
  editingFullWithoutHealth,
  includeDownloadUrls,
  requiresExternalTransferAck,
  acknowledgeExternalTransfer,
  onPayloadLevelChange,
  onIncludeDownloadUrlsChange,
  onAcknowledgeChange,
}: WebhookPayloadLevelPickerProps) {
  const { t } = useTranslation('webhooks');
  const groupId = useId();
  const ackId = useId();

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold text-foreground">{t('editor.payloadLevelLabel')}</legend>
        <div className="flex flex-col gap-2 pt-1">
          {WEBHOOK_PAYLOAD_LEVELS.map((level) => {
            const selected = payloadLevel === level;
            const disabled = level === 'full' && !canUseFull;
            const radioId = `${groupId}-${level}`;

            return (
              <label
                key={level}
                htmlFor={radioId}
                title={disabled ? t('editor.fullDisabledForSupport') : undefined}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors duration-150',
                  selected
                    ? level === 'full'
                      ? 'border-warning-foreground/40 bg-warning/40'
                      : 'border-primary bg-muted/40'
                    : 'border-border bg-card hover:bg-muted/30',
                  disabled && 'cursor-not-allowed opacity-55 hover:bg-card',
                )}
              >
                <input
                  id={radioId}
                  type="radio"
                  name={groupId}
                  value={level}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => onPayloadLevelChange(level)}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{t(`payloadLevels.${level}`)}</span>
                    {level === 'full' ? (
                      <Badge variant="warning">
                        <ShieldAlertIcon aria-hidden="true" className="size-3.5" />
                        {t('sensitiveBadge')}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {t(`payloadLevelDescriptions.${level}`)}
                  </p>
                  {disabled ? (
                    <p className="text-xs font-medium text-warning-foreground">{t('editor.fullDisabledForSupport')}</p>
                  ) : null}
                </div>
              </label>
            );
          })}
        </div>
      </fieldset>

      {editingFullWithoutHealth && payloadLevel === 'full' ? (
        <Alert variant="warning">
          <ShieldAlertIcon aria-hidden="true" />
          <p className="text-sm leading-relaxed">{t('editor.editingFullWithoutHealth')}</p>
        </Alert>
      ) : null}

      {payloadLevel === 'minimal' ? (
        <FieldDescription>{t('editor.includeDownloadUrlsMinimalHint')}</FieldDescription>
      ) : (
        <div className="rounded-2xl border border-border bg-muted/25 px-3.5 py-2.5">
          <SettingSwitch
            label={t('editor.includeDownloadUrlsLabel')}
            description={t('editor.includeDownloadUrlsDescription')}
            checked={includeDownloadUrls}
            onCheckedChange={onIncludeDownloadUrlsChange}
          />
        </div>
      )}

      {requiresExternalTransferAck ? (
        <Alert variant="warning" className="flex-col gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlertIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <AlertContent>
              <AlertTitle>{t('editor.gdprWarningTitle')}</AlertTitle>
              <p className="text-sm leading-relaxed">{t('editor.gdprWarningBody')}</p>
            </AlertContent>
          </div>
          <Field orientation="horizontal" className="items-start border-t border-warning-foreground/20 pt-2.5">
            <Checkbox
              id={ackId}
              className="mt-0.5"
              checked={acknowledgeExternalTransfer}
              onCheckedChange={(checked) => onAcknowledgeChange(checked)}
            />
            <FieldLabel htmlFor={ackId} className="text-sm leading-snug font-semibold text-warning-foreground">
              {t('editor.gdprAcknowledge')}
            </FieldLabel>
          </Field>
        </Alert>
      ) : null}
    </div>
  );
}
