import { AlertTriangleIcon, CircleAlertIcon, InfoIcon, ShieldAlertIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

interface OddilyNoticesProps {
  genderFieldEnabled: boolean;
  hasHealthAccess: boolean;
  canWrite: boolean;
  actionError: string | null;
  onDismissError: () => void;
}

export function OddilyNotices({
  genderFieldEnabled,
  hasHealthAccess,
  canWrite,
  actionError,
  onDismissError,
}: OddilyNoticesProps) {
  const { t } = useTranslation('oddily');

  if (genderFieldEnabled && hasHealthAccess && canWrite && actionError === null) {
    return null;
  }

  return (
    <div className="flex max-w-4xl flex-col gap-2.5">
      {!genderFieldEnabled ? (
        <Alert variant="warning">
          <AlertTriangleIcon aria-hidden="true" />
          <span>{t('notices.genderDisabled')}</span>
        </Alert>
      ) : null}

      {!hasHealthAccess ? (
        <Alert variant="info">
          <ShieldAlertIcon aria-hidden="true" />
          <span>{t('notices.healthHidden')}</span>
        </Alert>
      ) : null}

      {!canWrite ? (
        <Alert variant="info">
          <InfoIcon aria-hidden="true" />
          <span>{t('notices.readOnly')}</span>
        </Alert>
      ) : null}

      {actionError === null ? null : (
        <Alert variant="danger" role="alert" className="items-center justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('detail.close')}
            onClick={onDismissError}
            className="shrink-0 text-danger-foreground hover:bg-danger-foreground/10"
          >
            <XIcon aria-hidden="true" className="size-4" />
          </Button>
        </Alert>
      )}
    </div>
  );
}
