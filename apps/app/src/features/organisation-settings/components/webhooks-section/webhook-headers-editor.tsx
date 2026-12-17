import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  MAX_WEBHOOK_CUSTOM_HEADERS,
  WEBHOOK_MAX_CUSTOM_HEADER_NAME_LENGTH,
  WEBHOOK_MAX_CUSTOM_HEADER_VALUE_LENGTH,
  type WebhookHeaderErrorCode,
} from '@repo/schema/webhooks';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldDescription } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type {
  WebhookHeaderDraft,
  WebhookHeadersMode,
} from '@/features/organisation-settings/components/webhooks-section/use-webhook-editor.hook';

interface WebhookHeadersEditorProps {
  isEditing: boolean;
  existingHeaderNames: readonly string[];
  mode: WebhookHeadersMode;
  headers: readonly WebhookHeaderDraft[];
  validationError: { readonly code: WebhookHeaderErrorCode; readonly headerName?: string } | null;
  needsAtLeastOneRow: boolean;
  onModeChange: (mode: WebhookHeadersMode) => void;
  onAddRow: () => void;
  onUpdateRow: (id: string, patch: { name?: string; value?: string }) => void;
  onRemoveRow: (id: string) => void;
}

// Write-only custom HTTP headers editor (max 3). On Edit, supports 3 explicit states:
// keep (preserve stored values untouched), replace (enter >=1 new header), or clear (remove all).
export function WebhookHeadersEditor({
  isEditing,
  existingHeaderNames,
  mode,
  headers,
  validationError,
  needsAtLeastOneRow,
  onModeChange,
  onAddRow,
  onUpdateRow,
  onRemoveRow,
}: WebhookHeadersEditorProps) {
  const { t } = useTranslation('webhooks');

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">{t('editor.headers.label')}</span>
        {isEditing && mode !== 'keep' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={() => onModeChange('keep')}
          >
            {t('editor.headers.keepExisting')}
          </Button>
        ) : null}
      </div>
      <FieldDescription>{t('editor.headers.hint')}</FieldDescription>

      {isEditing && mode === 'keep' ? (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-muted/25 p-3">
          {existingHeaderNames.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t('editor.headers.savedEmpty')}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">{t('editor.headers.savedLabel')}</span>
              <div className="flex flex-wrap gap-1.5">
                {existingHeaderNames.map((name) => (
                  <Badge key={name} variant="outline" className="font-mono text-xs">
                    {name}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => onModeChange('replace')}>
              {t('editor.headers.replace')}
            </Button>
            {existingHeaderNames.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-danger-foreground"
                onClick={() => onModeChange('clear')}
              >
                {t('editor.headers.clearAll')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : isEditing && mode === 'clear' ? (
        <Alert variant="info">{t('editor.headers.clearingNotice')}</Alert>
      ) : (
        <div className="flex flex-col gap-2">
          {isEditing && existingHeaderNames.length > 0 ? (
            <p className="text-xs text-muted-foreground">{t('editor.headers.replacingNotice')}</p>
          ) : null}

          {headers.map((header) => (
            <div key={header.id} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]">
              <Input
                value={header.name}
                maxLength={WEBHOOK_MAX_CUSTOM_HEADER_NAME_LENGTH}
                placeholder={t('editor.headers.namePlaceholder')}
                aria-label={t('editor.headers.namePlaceholder')}
                className="font-mono text-xs"
                onChange={(event) => onUpdateRow(header.id, { name: event.target.value })}
              />
              <Input
                type="password"
                autoComplete="off"
                value={header.value}
                maxLength={WEBHOOK_MAX_CUSTOM_HEADER_VALUE_LENGTH}
                placeholder={t('editor.headers.valuePlaceholder')}
                aria-label={t('editor.headers.valuePlaceholder')}
                className="font-mono text-xs"
                onChange={(event) => onUpdateRow(header.id, { value: event.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('editor.headers.removeRow')}
                onClick={() => onRemoveRow(header.id)}
              >
                <Trash2Icon aria-hidden="true" className="size-4 text-muted-foreground" />
              </Button>
            </div>
          ))}

          {headers.length < MAX_WEBHOOK_CUSTOM_HEADERS ? (
            <div>
              <Button type="button" size="sm" variant="dashed" onClick={onAddRow}>
                <PlusIcon aria-hidden="true" className="size-3.5" />
                {t('editor.headers.add')}
              </Button>
            </div>
          ) : null}

          {needsAtLeastOneRow ? (
            <Alert variant="warning">{t('editor.headers.replaceNeedsOne')}</Alert>
          ) : validationError === null ? null : (
            <Alert variant="danger" role="alert">
              {t(`editor.headerErrors.${validationError.code}`, { name: validationError.headerName ?? '' })}
            </Alert>
          )}
        </div>
      )}
    </div>
  );
}
