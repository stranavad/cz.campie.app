import { BanIcon, BugIcon, ChevronDownIcon, ChevronUpIcon, HeartPulseIcon, MapPinIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ParticipantTickEntry } from '@repo/schema/health';
import { czechDateTime } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatHealthLogActor } from '@/features/health/helpers/health-log.helper';

interface HealthTickCardProps {
  entry: ParticipantTickEntry;
  cancelledBefore: readonly number[];
  canWrite: boolean;
  onOpenBodyMap: (entry: ParticipantTickEntry) => void;
  onCancel: (entry: ParticipantTickEntry) => void;
  onOpenHealthRecord?: () => void;
}

// One Tick row in the Camp health log timeline. Explicitly notes any earlier cancelled Tick numbers
// (e.g. "Klíště #2 (č. 1 stornováno)") and renders soft-cancelled Ticks as collapsed muted rows.
export function HealthTickCard({
  entry,
  cancelledBefore,
  canWrite,
  onOpenBodyMap,
  onCancel,
  onOpenHealthRecord,
}: HealthTickCardProps) {
  const { t } = useTranslation('health');
  const [cancelledExpanded, setCancelledExpanded] = useState(false);

  const isCancelled = entry.cancelledAt !== null;
  const removalVariant =
    entry.removalStatus === 'removed_whole' ? 'success' : entry.removalStatus === 'head_left' ? 'warning' : 'danger';

  if (isCancelled) {
    const cancelledByName = formatHealthLogActor(entry.cancelledBy);

    return (
      <div className="rounded-2xl border border-border-subtle bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        <button
          type="button"
          aria-expanded={cancelledExpanded}
          onClick={() => setCancelledExpanded((prev) => !prev)}
          className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 text-left"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant="neutral">{t('log.cancelledBadge')}</Badge>
            <span className="font-semibold text-foreground line-through">
              {entry.participantLastName} {entry.participantFirstName}
            </span>
            <span className="text-xs font-semibold line-through">
              {t('log.tick.title', { number: entry.sequenceNumber })}
            </span>
            <span className="text-xs">{czechDateTime(entry.foundAt)}</span>
          </div>
          {cancelledExpanded ? (
            <ChevronUpIcon aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0" />
          )}
        </button>

        {cancelledExpanded ? (
          <div className="mt-2 flex flex-col gap-1.5 border-t border-border-subtle pt-2.5 text-xs">
            <p>
              {t('log.revisions.fieldLine', {
                label: t('log.cancelReasonLabel'),
                value: entry.cancelReason ?? t('emergency.notProvided'),
              })}
            </p>
            {entry.cancelledAt === null ? null : (
              <p>
                {cancelledByName === null
                  ? t('log.cancelledAt', { date: czechDateTime(entry.cancelledAt) })
                  : t('log.cancelledByAt', { author: cancelledByName, date: czechDateTime(entry.cancelledAt) })}
              </p>
            )}
            <p>
              {t('log.tick.sideAndStatus', {
                side: t(`log.tick.sides.${entry.side}`),
                status: t(`log.tick.removal.${entry.removalStatus}`),
              })}
            </p>
            {entry.note === null ? null : <p className="whitespace-pre-wrap">{entry.note}</p>}
          </div>
        ) : null}
      </div>
    );
  }

  const foundByName = formatHealthLogActor(entry.foundBy);
  const tickHeading =
    cancelledBefore.length > 0
      ? t('log.tick.titleWithCancelled', {
          number: entry.sequenceNumber,
          cancelled: cancelledBefore.join(', '),
        })
      : t('log.tick.title', { number: entry.sequenceNumber });

  return (
    <Card className="gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <BugIcon aria-hidden="true" className="size-4 shrink-0 text-destructive" />
            <h3 className="text-base font-bold break-words">
              {onOpenHealthRecord === undefined ? (
                `${entry.participantLastName} ${entry.participantFirstName}`
              ) : (
                <button
                  type="button"
                  onClick={onOpenHealthRecord}
                  className="cursor-pointer text-left underline-offset-4 hover:text-brand-text hover:underline"
                >
                  {entry.participantLastName} {entry.participantFirstName}
                </button>
              )}
            </h3>
            {entry.oddil === null ? null : <Badge variant="neutral">{entry.oddil.name}</Badge>}
          </div>
          <span className="text-xs font-semibold text-foreground">{tickHeading}</span>
          <span className="text-xs text-muted-foreground">
            {foundByName === null
              ? t('log.tick.foundAt', { date: czechDateTime(entry.foundAt) })
              : t('log.tick.foundByAt', { date: czechDateTime(entry.foundAt), author: foundByName })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={removalVariant}>{t(`log.tick.removal.${entry.removalStatus}`)}</Badge>
          <Badge variant="neutral">{t(`log.tick.sides.${entry.side}`)}</Badge>
        </div>
      </div>

      {entry.note === null ? null : <p className="text-sm whitespace-pre-wrap">{entry.note}</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
        <Button type="button" variant="outline" size="sm" onClick={() => onOpenBodyMap(entry)}>
          <MapPinIcon aria-hidden="true" className="size-3.5" />
          {t('log.tick.showOnMap')}
        </Button>
        {canWrite ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onCancel(entry)}>
            <BanIcon aria-hidden="true" className="size-3.5" />
            {t('log.actions.cancel')}
          </Button>
        ) : null}
        {onOpenHealthRecord !== undefined ? (
          <Button type="button" variant="ghost" size="sm" onClick={onOpenHealthRecord}>
            <HeartPulseIcon aria-hidden="true" className="size-3.5" />
            {t('log.actions.openHealthRecord')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
