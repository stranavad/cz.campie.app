import { CheckIcon, CopyIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CreateApiKeyBody, CreatedApiKey } from '@repo/schema/organisations';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { HttpError } from '@/lib/api';

interface ApiKeyCreateDialogProps {
  open: boolean;
  isSubmitting: boolean;
  error: Error | null;
  created: CreatedApiKey | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (body: CreateApiKeyBody) => void;
}

function parseOriginsInput(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function ApiKeyCreateDialog({
  open,
  isSubmitting,
  error,
  created,
  onOpenChange,
  onSubmit,
}: ApiKeyCreateDialogProps) {
  const { t } = useTranslation('organisationSettings');
  const [name, setName] = useState('');
  const [originsText, setOriginsText] = useState('');
  const [copied, setCopied] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setName('');
      setOriginsText('');
      setCopied(false);
    }

    onOpenChange(nextOpen);
  };

  const canSubmit = name.trim().length > 0 && !isSubmitting;

  const handleSubmit = () => {
    if (!canSubmit) {
      return;
    }

    onSubmit({
      name: name.trim(),
      allowedReturnOrigins: parseOriginsInput(originsText),
    });
  };

  const handleCopy = async (secret: string) => {
    await navigator.clipboard.writeText(secret);
    setCopied(true);
  };

  const errorMessage = (() => {
    if (error === null) {
      return null;
    }

    if (error instanceof HttpError && error.code === 'api_key_origin_invalid') {
      return t('apiKeys.invalidOrigin');
    }

    return t('apiKeys.createDialog.failure');
  })();

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {created === null ? (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>{t('apiKeys.createDialog.title')}</DialogTitle>
              <DialogDescription>{t('apiKeys.createDialog.description')}</DialogDescription>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                handleSubmit();
              }}
              className="flex flex-col gap-4"
            >
              <Field>
                <FieldLabel htmlFor="api-key-create-name">{t('apiKeys.nameLabel')}</FieldLabel>
                <Input
                  id="api-key-create-name"
                  maxLength={100}
                  value={name}
                  placeholder={t('apiKeys.namePlaceholder')}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="api-key-create-origins">{t('apiKeys.originsLabel')}</FieldLabel>
                <Textarea
                  id="api-key-create-origins"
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
                  {isSubmitting ? t('apiKeys.createDialog.submitting') : t('apiKeys.createDialog.submit')}
                </Button>
              </div>
            </form>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>{t('apiKeys.createDialog.createdTitle')}</DialogTitle>
            </div>

            <Alert variant="warning">{t('apiKeys.createDialog.createdWarning')}</Alert>

            <div className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/50 p-3">
              <code className="break-all font-mono text-xs text-foreground select-all">{created.secret}</code>
              <div>
                <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy(created.secret)}>
                  {copied ? (
                    <>
                      <CheckIcon aria-hidden="true" className="size-4" />
                      {t('apiKeys.createDialog.copied')}
                    </>
                  ) : (
                    <>
                      <CopyIcon aria-hidden="true" className="size-4" />
                      {t('apiKeys.createDialog.copy')}
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="button" onClick={() => handleOpenChange(false)}>
                {t('apiKeys.createDialog.done')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
