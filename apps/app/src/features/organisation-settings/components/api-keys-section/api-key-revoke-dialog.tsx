import { useTranslation } from 'react-i18next';

import type { ApiKey } from '@repo/schema/organisations';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { HttpError } from '@/lib/api';

interface ApiKeyRevokeDialogProps {
  apiKey: ApiKey | null;
  isRevoking: boolean;
  error: Error | null;
  onClose: () => void;
  onConfirm: (apiKeyId: string) => void;
}

export function ApiKeyRevokeDialog({ apiKey, isRevoking, error, onClose, onConfirm }: ApiKeyRevokeDialogProps) {
  const { t } = useTranslation('organisationSettings');

  const errorMessage = (() => {
    if (error === null) {
      return null;
    }

    if (error instanceof HttpError && error.code === 'api_key_revoked') {
      return t('apiKeys.alreadyRevoked');
    }

    return t('apiKeys.revokeDialog.failure');
  })();

  return (
    <Dialog
      open={apiKey !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogTitle>{t('apiKeys.revokeDialog.title')}</DialogTitle>
        <DialogDescription>{t('apiKeys.revokeDialog.description', { name: apiKey?.name ?? '' })}</DialogDescription>

        {errorMessage === null ? null : (
          <Alert variant="danger" role="alert">
            {errorMessage}
          </Alert>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose render={<Button type="button" variant="outline" disabled={isRevoking} />}>
            {t('apiKeys.revokeDialog.cancel')}
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            disabled={apiKey === null || isRevoking}
            onClick={() => {
              if (apiKey !== null) {
                onConfirm(apiKey.id);
              }
            }}
          >
            {t('apiKeys.revokeDialog.confirm')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
