import { ArchiveIcon, ClockIcon, DownloadIcon, MailIcon, ShieldCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { czechDateTime } from '@repo/schema/shared';

import { SettingsSection } from '@/components/settings-section';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAccountQuery } from '@/core/account';
import {
  useFullExportQuery,
  useFullExportsQuery,
  useStartFullExportMutation,
} from '@/features/organisation-settings/api/organisation-settings.queries';
import { FullExportStepUpDialog } from '@/features/organisation-settings/components/full-export-section/full-export-step-up-dialog';

function formatBytes(bytes: number | null): string {
  if (bytes === null) {
    return '-';
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const kb = bytes / 1024;

  if (kb < 1024) {
    return `${kb.toFixed(1).replace('.', ',')} KB`;
  }

  const mb = kb / 1024;

  if (mb < 1024) {
    return `${mb.toFixed(1).replace('.', ',')} MB`;
  }

  return `${(mb / 1024).toFixed(2).replace('.', ',')} GB`;
}

// Owner-only card for downloading the entire Organisation as an encrypted ZIP archive after fresh step-up auth.
export function FullExportSection({ organisationId }: { organisationId: string }) {
  const { t } = useTranslation('organisationSettings');
  const account = useAccountQuery();
  const totpEnabled = account.data?.totp !== null && account.data?.totp !== undefined;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [startedId, setStartedId] = useState<string | null>(null);

  const recent = useFullExportsQuery(organisationId);
  const activeId = startedId ?? recent.data?.[0]?.id ?? null;
  const current = useFullExportQuery(organisationId, activeId);
  const start = useStartFullExportMutation(organisationId);

  const activeExport = current.data ?? recent.data?.[0] ?? null;
  const isWorking = activeExport?.status === 'pending' && !current.gaveUp;

  const handleOpenDialog = () => {
    start.reset();
    setDialogOpen(true);
  };

  const handleStepUpSubmit = (credential: { password?: string; totpCode?: string }) => {
    start.mutate(credential, {
      onSuccess: (created) => {
        setStartedId(created.id);
        setDialogOpen(false);
      },
    });
  };

  return (
    <SettingsSection title={t('fullExport.title')} description={t('fullExport.intro')}>
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm">
        <p className="font-semibold text-foreground">{t('fullExport.noticeTitle')}</p>
        <ul className="flex flex-col gap-2 text-muted-foreground">
          <li className="flex items-start gap-2.5">
            <ShieldCheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-foreground" />
            <span>{t('fullExport.noticeStepUp')}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <MailIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-foreground" />
            <span>{t('fullExport.noticeOwnersEmail')}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <ClockIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-foreground" />
            <span>{t('fullExport.noticeExpiry')}</span>
          </li>
        </ul>
      </div>

      {current.isError ? <Alert variant="danger">{t('fullExport.loadError')}</Alert> : null}

      {isWorking ? (
        <Alert>
          <div className="flex flex-col gap-1">
            <p className="font-semibold">{t('fullExport.working')}</p>
            <p className="text-muted-foreground">{t('fullExport.workingHint')}</p>
          </div>
        </Alert>
      ) : null}

      {current.gaveUp ? <Alert variant="warning">{t('fullExport.slow')}</Alert> : null}

      {activeExport?.status === 'ready' && activeExport.file !== null && activeExport.expiresAt !== null ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/40 p-4">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-semibold text-foreground">{t('fullExport.readyTitle')}</p>
            <p className="text-xs text-muted-foreground">
              {t('fullExport.readyMeta', {
                size: formatBytes(activeExport.sizeBytes),
                until: czechDateTime(activeExport.expiresAt),
              })}
            </p>
          </div>
          <div>
            <a href={activeExport.file.url} download className={buttonVariants()}>
              <DownloadIcon aria-hidden="true" className="size-4" />
              {t('fullExport.download')}
            </a>
          </div>
        </div>
      ) : null}

      {activeExport?.status === 'expired' ? <Alert variant="warning">{t('fullExport.expired')}</Alert> : null}

      {activeExport?.status === 'failed' ? <Alert variant="danger">{t('fullExport.failed')}</Alert> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={handleOpenDialog} disabled={isWorking}>
          <ArchiveIcon aria-hidden="true" className="size-4" />
          {t('fullExport.start')}
        </Button>
      </div>

      <FullExportStepUpDialog
        open={dialogOpen}
        totpEnabled={totpEnabled}
        isSubmitting={start.isPending}
        error={start.error}
        onOpenChange={setDialogOpen}
        onSubmit={handleStepUpSubmit}
      />
    </SettingsSection>
  );
}
