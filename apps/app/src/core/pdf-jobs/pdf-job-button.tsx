import { ExternalLinkIcon, FileDownIcon, LoaderCircleIcon, RotateCwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { GeneratedPdfJob } from '@repo/schema/documents';

import { Button, buttonVariants } from '@/components/ui/button';
import { usePdfJob } from '@/core/pdf-jobs/use-pdf-job.hook';
import { cn } from '@/lib/utils';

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

// Mobile-safe async PDF generator: triggers a background job, polls until ready, and shows a direct clickable
// "Otevřít PDF" link button so mobile browsers never popup-block the download. Keying by scopeKey ensures
// switching Participants or templates never displays a previously generated link for another record.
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
  const { request, file, isWorking, isFailed, isExpired, gaveUp } = usePdfJob({ scopeKey, start, poll });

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
