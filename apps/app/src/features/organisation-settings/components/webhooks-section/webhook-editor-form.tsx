import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import type { CampSummary } from '@repo/schema/camps';
import type { CreateWebhookBody, UpdateWebhookBody, Webhook } from '@repo/schema/organisations';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { useWebhookEditor } from '@/features/organisation-settings/components/webhooks-section/use-webhook-editor.hook';
import { WebhookEventPicker } from '@/features/organisation-settings/components/webhooks-section/webhook-event-picker';
import { WebhookHeadersEditor } from '@/features/organisation-settings/components/webhooks-section/webhook-headers-editor';
import { WebhookPayloadLevelPicker } from '@/features/organisation-settings/components/webhooks-section/webhook-payload-level-picker';
import { WebhookPayloadPreview } from '@/features/organisation-settings/components/webhooks-section/webhook-payload-preview';
import { HttpError } from '@/lib/api';

const KNOWN_SUBMIT_ERROR_CODES = [
  'webhook_url_invalid',
  'webhook_headers_invalid',
  'webhook_limit_reached',
  'webhook_camp_not_found',
  'webhook_external_transfer_ack_required',
  'health_permission_required',
] as const;

export interface WebhookEditorFormProps {
  webhook: Webhook | null;
  camps: readonly CampSummary[];
  canReadCamps: boolean;
  canUseFull: boolean;
  isSubmitting: boolean;
  error: Error | null;
  onCancel: () => void;
  onCreate: (body: CreateWebhookBody) => void;
  onUpdate: (webhookId: string, body: UpdateWebhookBody) => void;
}

export function WebhookEditorForm({
  webhook,
  camps,
  canReadCamps,
  canUseFull,
  isSubmitting,
  error,
  onCancel,
  onCreate,
  onUpdate,
}: WebhookEditorFormProps) {
  const { t } = useTranslation('webhooks');
  const formId = useId();
  const campScopeLabelId = `${formId}-camp-scope`;
  const canSelectCamps =
    canReadCamps && (camps.length > 1 || (webhook?.campIds !== null && webhook?.campIds !== undefined));
  const editor = useWebhookEditor({ initial: webhook, canSelectCamps, canUseFull });

  const submitError = (() => {
    if (error === null) {
      return null;
    }

    if (error instanceof HttpError) {
      const knownCode = KNOWN_SUBMIT_ERROR_CODES.find((code) => code === error.code);

      if (knownCode !== undefined) {
        return t(`editor.submitErrors.${knownCode}`);
      }
    }

    return t('editor.submitErrors.unexpected');
  })();

  const handleSubmit = () => {
    if (!editor.canSubmit || isSubmitting) {
      return;
    }

    if (webhook === null) {
      onCreate(editor.buildCreateBody());
    } else {
      onUpdate(webhook.id, editor.buildUpdateBody());
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        handleSubmit();
      }}
      className="flex flex-col gap-5"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          <Field>
            <FieldLabel htmlFor={`${formId}-name`}>{t('editor.nameLabel')}</FieldLabel>
            <Input
              id={`${formId}-name`}
              maxLength={100}
              value={editor.name}
              placeholder={t('editor.namePlaceholder')}
              onChange={(event) => editor.setName(event.target.value)}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor={`${formId}-url`}>{t('editor.urlLabel')}</FieldLabel>
            <Input
              id={`${formId}-url`}
              type="url"
              maxLength={2048}
              value={editor.url}
              placeholder={t('editor.urlPlaceholder')}
              aria-invalid={editor.urlErrorCode !== null}
              className="font-mono text-sm"
              onBlur={() => editor.setUrlTouched(true)}
              onChange={(event) => editor.setUrl(event.target.value)}
            />
            <FieldDescription>{t('editor.urlHint')}</FieldDescription>
            {editor.urlErrorCode === null ? null : (
              <FieldError>{t(`editor.urlErrors.${editor.urlErrorCode}`)}</FieldError>
            )}
          </Field>

          {canSelectCamps ? (
            <div className="flex flex-col gap-2.5">
              <span id={campScopeLabelId} className="text-sm font-semibold text-foreground">
                {t('editor.campScopeLabel')}
              </span>
              <SegmentedControl aria-labelledby={campScopeLabelId} className="self-start">
                <SegmentedControlItem selected={editor.campScope === 'all'} onClick={() => editor.setCampScope('all')}>
                  {t('editor.campScopeAll')}
                </SegmentedControlItem>
                <SegmentedControlItem
                  selected={editor.campScope === 'selected'}
                  onClick={() => editor.setCampScope('selected')}
                >
                  {t('editor.campScopeSelected')}
                </SegmentedControlItem>
              </SegmentedControl>
              {editor.campScope === 'selected' ? (
                <div className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/25 p-3">
                  {camps.map((camp) => {
                    const campId = `${formId}-camp-${camp.id}`;

                    return (
                      <Field key={camp.id} orientation="horizontal">
                        <Checkbox
                          id={campId}
                          checked={editor.selectedCampIds.includes(camp.id)}
                          onCheckedChange={(checked) => editor.toggleCamp(camp.id, checked)}
                        />
                        <FieldLabel htmlFor={campId} className="font-normal">
                          {camp.name}
                        </FieldLabel>
                      </Field>
                    );
                  })}
                  {editor.campSelectionValid ? null : <FieldError>{t('editor.campScopeNeedOne')}</FieldError>}
                </div>
              ) : null}
            </div>
          ) : !canReadCamps && webhook?.campIds ? (
            <FieldDescription>{t('editor.campScopePreservedNote')}</FieldDescription>
          ) : null}

          <WebhookEventPicker selected={editor.events} onChange={editor.setEvents} />

          <WebhookPayloadLevelPicker
            payloadLevel={editor.payloadLevel}
            canUseFull={canUseFull}
            editingFullWithoutHealth={editor.editingFullWithoutHealth}
            includeDownloadUrls={editor.includeDownloadUrls}
            requiresExternalTransferAck={editor.requiresExternalTransferAck}
            acknowledgeExternalTransfer={editor.acknowledgeExternalTransfer}
            onPayloadLevelChange={editor.handlePayloadLevelChange}
            onIncludeDownloadUrlsChange={editor.handleIncludeDownloadUrlsChange}
            onAcknowledgeChange={editor.setAcknowledgeExternalTransfer}
          />

          <WebhookHeadersEditor
            isEditing={editor.isEditing}
            existingHeaderNames={webhook?.customHeaderNames ?? []}
            mode={editor.headersMode}
            headers={editor.headers}
            validationError={editor.headersError}
            needsAtLeastOneRow={editor.replaceNeedsAtLeastOne}
            onModeChange={editor.handleHeadersModeChange}
            onAddRow={editor.addHeaderRow}
            onUpdateRow={editor.updateHeaderRow}
            onRemoveRow={editor.removeHeaderRow}
          />
        </div>

        <div className="lg:sticky lg:top-0">
          <WebhookPayloadPreview
            events={editor.events}
            payloadLevel={editor.payloadLevel}
            includeDownloadUrls={editor.includeDownloadUrls}
          />
        </div>
      </div>

      {submitError === null ? null : (
        <Alert variant="danger" role="alert">
          {submitError}
        </Alert>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          {t('editor.cancel')}
        </Button>
        <Button type="submit" disabled={!editor.canSubmit || isSubmitting}>
          {isSubmitting
            ? t(editor.isEditing ? 'editor.saving' : 'editor.creating')
            : t(editor.isEditing ? 'editor.saveSubmit' : 'editor.createSubmit')}
        </Button>
      </div>
    </form>
  );
}
