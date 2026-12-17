import { ExternalLinkIcon, FileDownIcon, LoaderCircleIcon, RotateCwIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import type { GeneratedPdfJob } from '@repo/schema/documents';

import { Button, buttonVariants } from '@/components/ui/button';
import { usePdfJob } from '@/core/pdf-jobs/use-pdf-job.hook';
import { cn } from '@/lib/utils';

// Triggers a direct same-origin download via an anchor with `download`, avoiding async window.open() popup blockers.
function triggerFileDownload(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = '';
  link.rel = 'noreferrer';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
}

export interface PdfJobButtonProps {
  label: string;
  scopeKey: readonly unknown[];
  start: () => Promise<GeneratedPdfJob>;
  poll: (jobId: string, signal?: AbortSignal) => Promise<GeneratedPdfJob>;
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm';
  allowRegenerate?: boolean;
  className?: string;
}

// Async PDF generator: triggers a background job, polls until ready, starts the download automatically once
// per generated job, and keeps a clickable "Otevřít PDF" link as fallback or for reopening. Keying by
// scopeKey ensures switching Participants or templates never displays a link for another record.
export function PdfJobButton(props: PdfJobButtonProps) {
  return <PdfJobButtonInner key={JSON.stringify(props.scopeKey)} {...props} />;
}

function PdfJobButtonInner({
  label,
  scopeKey,
  start,
  poll,
  variant = 'outline',
  size = 'sm',
  allowRegenerate = false,
  className,
}: PdfJobButtonProps) {
  const { t } = useTranslation('common');
  const { request, jobId, file, isWorking, isFailed, isExpired, gaveUp } = usePdfJob({ scopeKey, start, poll });
  const downloadedJobId = useRef<string | null>(null);

  useEffect(() => {
    if (jobId === null || file === null || downloadedJobId.current === jobId) {
      return;
    }

    downloadedJobId.current = jobId;
    triggerFileDownload(file.url);
  }, [jobId, file]);

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {file !== null ? (
        <>
          <a
            href={file.url}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({
              variant: 'default',
              size,
              className: 'min-h-11 bg-primary in-data-[actions=brand]:bg-brand',
            })}
          >
            <ExternalLinkIcon aria-hidden="true" className="size-4" />
            {t('pdfJob.open')}
          </a>
          {allowRegenerate ? (
            <Button type="button" variant="outline" size={size} onClick={request} className="min-h-11">
              <RotateCwIcon aria-hidden="true" className="size-4" />
              {t('pdfJob.regenerate')}
            </Button>
          ) : null}
        </>
      ) : (
        <Button type="button" variant={variant} size={size} disabled={isWorking} onClick={request} className="min-h-11">
          {isWorking ? (
            <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <FileDownIcon aria-hidden="true" className="size-4" />
          )}
          {isWorking ? t('pdfJob.generating') : label}
        </Button>
      )}
      {isFailed ? <span className="text-xs text-destructive">{t('pdfJob.failed')}</span> : null}
      {isExpired ? <span className="text-xs text-muted-foreground">{t('pdfJob.expired')}</span> : null}
      {gaveUp ? <span className="text-xs text-muted-foreground">{t('pdfJob.slow')}</span> : null}
    </div>
  );
}
