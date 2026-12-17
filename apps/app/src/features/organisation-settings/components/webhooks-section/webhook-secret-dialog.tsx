import { CheckIcon, CopyIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { WebhookWithSecret } from '@repo/schema/organisations';
import { czechDateTime } from '@repo/schema/shared';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

interface WebhookSecretDialogProps {
  reveal: { readonly mode: 'created' | 'rotated'; readonly result: WebhookWithSecret } | null;
  onClose: () => void;
}

// One-time whsec_... signing secret reveal modal (Create and Rotate).
export function WebhookSecretDialog({ reveal, onClose }: WebhookSecretDialogProps) {
  const { t } = useTranslation('webhooks');
  const [copied, setCopied] = useState(false);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setCopied(false);
      onClose();
    }
  };

  const handleCopy = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Dialog open={reveal !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {reveal === null ? null : (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>
                {t(reveal.mode === 'created' ? 'secretDialog.createdTitle' : 'secretDialog.rotatedTitle')}
              </DialogTitle>
              <DialogDescription>{t('secretDialog.description')}</DialogDescription>
            </div>

            <Alert variant="warning">{t('secretDialog.oneTimeWarning')}</Alert>

            {reveal.mode === 'rotated' && reveal.result.webhook.previousSecretExpiresAt !== null ? (
              <Alert variant="info">
                {t('secretDialog.rotationNotice', {
                  until: czechDateTime(reveal.result.webhook.previousSecretExpiresAt),
                })}
              </Alert>
            ) : null}

            <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-muted/50 p-3.5">
              <code className="break-all font-mono text-xs text-foreground select-all">{reveal.result.secret}</code>
              <div>
                <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy(reveal.result.secret)}>
                  {copied ? (
                    <>
                      <CheckIcon aria-hidden="true" className="size-4" />
                      {t('secretDialog.copied')}
                    </>
                  ) : (
                    <>
                      <CopyIcon aria-hidden="true" className="size-4" />
                      {t('secretDialog.copy')}
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="button" onClick={() => handleOpenChange(false)}>
                {t('secretDialog.done')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
