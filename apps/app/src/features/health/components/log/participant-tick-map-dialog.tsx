import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ParticipantTickEntry, TickSide } from '@repo/schema/health';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { PdfJobButton, pdfJobsService } from '@/core/pdf-jobs';
import { useTurnusHealthLogQuery } from '@/features/health/api/health.queries';
import { healthService } from '@/features/health/api/health.service';
import { TickBodyMap } from '@/features/health/components/log/tick-body-map';

interface ParticipantTickMapDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organisationId: string;
  turnusId: string;
  participantId: string | null;
  participantName: string;
  initialSide?: TickSide;
  canWrite: boolean;
  canPrintDepartureSlip: boolean;
  onAddTick?: (participantId: string) => void;
  onCancelTick?: (tick: ParticipantTickEntry) => void;
}

// Read-only (or write-capable for health:write) SVG Tick body map viewer for one Participant,
// displaying all numbered active pins and noting any soft-cancelled Tick numbers.
export function ParticipantTickMapDialog({
  open,
  onOpenChange,
  organisationId,
  turnusId,
  participantId,
  participantName,
  initialSide = 'front',
  canWrite,
  canPrintDepartureSlip,
  onAddTick,
  onCancelTick,
}: ParticipantTickMapDialogProps) {
  const { t } = useTranslation('health');
  const query = useTurnusHealthLogQuery(
    organisationId,
    turnusId,
    { participantId: participantId ?? undefined, includeCancelled: true },
    open && participantId !== null,
  );

  const ticks = (query.data?.entries ?? []).filter((entry): entry is ParticipantTickEntry => entry.kind === 'tick');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <DialogTitle>{t('log.tick.mapDialogTitle', { name: participantName })}</DialogTitle>
            <DialogDescription>{t('log.tick.mapDialogDescription')}</DialogDescription>
          </div>
          {canWrite && participantId !== null && onAddTick !== undefined ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                onAddTick(participantId);
              }}
            >
              <PlusIcon aria-hidden="true" className="size-4" />
              {t('log.actions.newTick')}
            </Button>
          ) : null}
        </div>

        {query.isPending ? (
          <Skeleton className="h-80 w-full rounded-2xl" />
        ) : query.isError ? (
          <Alert variant="danger" role="alert">
            {t('log.error')}
          </Alert>
        ) : (
          <TickBodyMap
            key={`${participantId ?? 'none'}-${initialSide}`}
            ticks={ticks}
            initialSide={initialSide}
            canWrite={canWrite}
            onCancelTick={onCancelTick}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
          {canPrintDepartureSlip && participantId !== null ? (
            <PdfJobButton
              label={t('log.tick.departureSlip.button')}
              variant="outline"
              size="sm"
              allowRegenerate
              scopeKey={['tick-departure-slip', organisationId, participantId]}
              start={() => healthService.requestTickDepartureSlip(organisationId, participantId)}
              poll={(jobId, signal) => pdfJobsService.getAdminJob(organisationId, jobId, signal)}
            />
          ) : (
            <span />
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('log.tick.closeMap')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
