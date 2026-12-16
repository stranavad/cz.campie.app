import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { GeneratedPdfJob } from '@repo/schema/documents';

import { IconTile } from '@/components/icon-tile';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PdfJobButton, pdfJobsService } from '@/core/pdf-jobs';

export interface PrintoutCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  formatLabel: string;
  organisationId: string;
  scopeKey: readonly unknown[];
  start: () => Promise<GeneratedPdfJob>;
  note?: string;
  controls?: ReactNode;
}

export function PrintoutCard({
  icon,
  title,
  description,
  formatLabel,
  organisationId,
  scopeKey,
  start,
  note,
  controls,
}: PrintoutCardProps) {
  const { t } = useTranslation('printouts');

  return (
    <Card className="flex flex-col justify-between gap-4 p-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <IconTile className="shrink-0">{icon}</IconTile>
            <h2 className="text-heading min-w-0 break-words">{title}</h2>
          </div>
          <Badge variant="neutral" className="shrink-0">
            {formatLabel}
          </Badge>
        </div>

        <p className="text-sm text-muted-foreground">{description}</p>
        {note !== undefined ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        {controls}
      </div>

      <div className="pt-1">
        <PdfJobButton
          label={t('generate')}
          variant="default"
          size="default"
          allowRegenerate
          scopeKey={scopeKey}
          start={start}
          poll={(jobId, signal) => pdfJobsService.getAdminJob(organisationId, jobId, signal)}
        />
      </div>
    </Card>
  );
}
