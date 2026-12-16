import { BugIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { IconTile } from '@/components/icon-tile';
import { Card } from '@/components/ui/card';
import { PdfJobButton, pdfJobsService } from '@/core/pdf-jobs';
import { healthService } from '@/features/health/api/health.service';

export interface TickDepartureSlipCardProps {
  organisationId: string;
  participantId: string;
}

// Per-Participant departure-day Tick slip trigger on /platform/zdravotnik (honouring US 183 that Ticks
// stay off the online Guardian portal and are handed over on paper with a vector SVG body map).
export function TickDepartureSlipCard({ organisationId, participantId }: TickDepartureSlipCardProps) {
  const { t } = useTranslation('health');

  return (
    <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <IconTile>
          <BugIcon className="size-5" />
        </IconTile>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-heading">{t('log.tick.departureSlip.title')}</h3>
          <p className="text-sm text-muted-foreground">{t('log.tick.departureSlip.description')}</p>
        </div>
      </div>

      <div className="shrink-0">
        <PdfJobButton
          label={t('log.tick.departureSlip.button')}
          variant="outline"
          size="default"
          allowRegenerate
          scopeKey={['tick-departure-slip', organisationId, participantId]}
          start={() => healthService.requestTickDepartureSlip(organisationId, participantId)}
          poll={(jobId, signal) => pdfJobsService.getAdminJob(organisationId, jobId, signal)}
        />
      </div>
    </Card>
  );
}
