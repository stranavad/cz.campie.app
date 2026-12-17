import { useTranslation } from 'react-i18next';

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  WebhookEditorForm,
  type WebhookEditorFormProps,
} from '@/features/organisation-settings/components/webhooks-section/webhook-editor-form';

interface WebhookEditorDialogProps extends Omit<WebhookEditorFormProps, 'onCancel'> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Responsive two-column Create/Edit dialog with live JSON/TypeScript payload preview.
export function WebhookEditorDialog({
  open,
  webhook,
  camps,
  canReadCamps,
  canUseFull,
  isSubmitting,
  error,
  onOpenChange,
  onCreate,
  onUpdate,
}: WebhookEditorDialogProps) {
  const { t } = useTranslation('webhooks');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <div className="flex flex-col gap-1">
          <DialogTitle>{t(webhook === null ? 'editor.createTitle' : 'editor.editTitle')}</DialogTitle>
          <DialogDescription>
            {t(webhook === null ? 'editor.createDescription' : 'editor.editDescription')}
          </DialogDescription>
        </div>

        {open ? (
          <WebhookEditorForm
            key={webhook?.id ?? 'new'}
            webhook={webhook}
            camps={camps}
            canReadCamps={canReadCamps}
            canUseFull={canUseFull}
            isSubmitting={isSubmitting}
            error={error}
            onCancel={() => onOpenChange(false)}
            onCreate={onCreate}
            onUpdate={onUpdate}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
