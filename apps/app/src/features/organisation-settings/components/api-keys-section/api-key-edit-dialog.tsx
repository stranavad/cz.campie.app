import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ApiKey, UpdateApiKeyBody } from '@repo/schema/organisations';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { HttpError } from '@/lib/api';

interface ApiKeyEditDialogProps {
  apiKey: ApiKey | null;
  isSubmitting: boolean;
  error: Error | null;
  onClose: () => void;
  onSubmit: (apiKeyId: string, body: UpdateApiKeyBody) => void;
}

function parseOriginsInput(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function ApiKeyEditDialog({ apiKey, isSubmitting, error, onClose, onSubmit }: ApiKeyEditDialogProps) {
  const { t } = useTranslation('organisationSettings');
  const [draftKeyId, setDraftKeyId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [originsText, setOriginsText] = useState('');

  if (apiKey !== null && draftKeyId !== apiKey.id) {
    setDraftKeyId(apiKey.id);
    setName(apiKey.name);
    setOriginsText(apiKey.allowedReturnOrigins.join('\n'));
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setDraftKeyId(null);
      onClose();
    }
  };

  const canSubmit = apiKey !== null && name.trim().length > 0 && !isSubmitting;

  const handleSubmit = () => {
    if (!canSubmit) {
      return;
    }

    onSubmit(apiKey.id, {
      name: name.trim(),
      allowedReturnOrigins: parseOriginsInput(originsText),
    });
  };

  const errorMessage = (() => {
    if (error === null) {
      return null;
    }

    if (error instanceof HttpError) {
      if (error.code === 'api_key_origin_invalid') {
        return t('apiKeys.invalidOrigin');
      }

      if (error.code === 'api_key_revoked') {
        return t('apiKeys.alreadyRevoked');
      }
    }

    return t('apiKeys.editDialog.failure');
  })();

  return (
    <Dialog open={apiKey !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <div className="flex flex-col gap-1">
          <DialogTitle>{t('apiKeys.editDialog.title')}</DialogTitle>
          <DialogDescription>{t('apiKeys.editDialog.description')}</DialogDescription>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor="api-key-edit-name">{t('apiKeys.nameLabel')}</FieldLabel>
            <Input
              id="api-key-edit-name"
              maxLength={100}
              value={name}
              placeholder={t('apiKeys.namePlaceholder')}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="api-key-edit-origins">{t('apiKeys.originsLabel')}</FieldLabel>
            <Textarea
              id="api-key-edit-origins"
              rows={3}
              value={originsText}
              placeholder={t('apiKeys.originsPlaceholder')}
              onChange={(event) => setOriginsText(event.target.value)}
            />
            <FieldDescription>{t('apiKeys.originsHint')}</FieldDescription>
          </Field>

          {errorMessage === null ? null : (
            <Alert variant="danger" role="alert">
              {errorMessage}
            </Alert>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={isSubmitting}>
              {t('apiKeys.cancel')}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {isSubmitting ? t('apiKeys.saving') : t('apiKeys.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
