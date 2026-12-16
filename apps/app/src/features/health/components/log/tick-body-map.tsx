import { BanIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ParticipantTickEntry, TickSide } from '@repo/schema/health';
import { czechDateTime } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl, SegmentedControlCount, SegmentedControlItem } from '@/components/ui/segmented-control';
import { TickBodySvg, type PendingTickPin } from '@/features/health/components/log/tick-body-svg';
import { cancelledTickNumbersBefore, formatHealthLogActor } from '@/features/health/helpers/health-log.helper';
import { cn } from '@/lib/utils';

interface TickBodyMapProps {
  ticks: readonly ParticipantTickEntry[];
  interactive?: boolean;
  pendingPin?: PendingTickPin | null;
  initialSide?: TickSide;
  canWrite?: boolean;
  onPlacePin?: (side: TickSide, xPct: number, yPct: number) => void;
  onCancelTick?: (tick: ParticipantTickEntry) => void;
}

// Responsive vector SVG Tick map: full-width Front|Back tab switch on phones (< md, ~340px silhouette
// for comfortable thumb taps) and side-by-side silhouettes on tablet/desktop, plus a tappable list of
// numbered Ticks below (handling overlapping pins and explicitly noting any cancelled sequence numbers).
export function TickBodyMap({
  ticks,
  interactive = false,
  pendingPin = null,
  initialSide = 'front',
  canWrite = false,
  onPlacePin,
  onCancelTick,
}: TickBodyMapProps) {
  const { t } = useTranslation('health');
  const [mobileSide, setMobileSide] = useState<TickSide>(initialSide);
  const [selectedTickId, setSelectedTickId] = useState<string | null>(null);

  const activeTicks = ticks
    .filter((tick) => tick.cancelledAt === null)
    .toSorted((left, right) => left.sequenceNumber - right.sequenceNumber);
  const cancelledTicks = ticks
    .filter((tick) => tick.cancelledAt !== null)
    .toSorted((left, right) => left.sequenceNumber - right.sequenceNumber);
  const frontCount = activeTicks.filter((tick) => tick.side === 'front').length;
  const backCount = activeTicks.filter((tick) => tick.side === 'back').length;

  function handleSelectTick(tickId: string) {
    setSelectedTickId(tickId);
    const match = activeTicks.find((tick) => tick.id === tickId);

    if (match !== undefined) {
      setMobileSide(match.side);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Phone (< md): full-width Front | Back tab switch so one large silhouette fits thumb taps cleanly. */}
      <div className="flex flex-col gap-3 md:hidden">
        <SegmentedControl className="grid w-full grid-cols-2" aria-label={t('log.tick.sideSwitchLabel')}>
          <SegmentedControlItem
            selected={mobileSide === 'front'}
            className="w-full justify-center"
            onClick={() => setMobileSide('front')}
          >
            <span>{t('log.tick.sides.front')}</span>
            {frontCount > 0 ? <SegmentedControlCount>{frontCount}</SegmentedControlCount> : null}
          </SegmentedControlItem>
          <SegmentedControlItem
            selected={mobileSide === 'back'}
            className="w-full justify-center"
            onClick={() => setMobileSide('back')}
          >
            <span>{t('log.tick.sides.back')}</span>
            {backCount > 0 ? <SegmentedControlCount>{backCount}</SegmentedControlCount> : null}
          </SegmentedControlItem>
        </SegmentedControl>

        <TickBodySvg
          side={mobileSide}
          ticks={ticks}
          selectedTickId={selectedTickId}
          pendingPin={pendingPin}
          interactive={interactive}
          onPlacePin={onPlacePin}
          onSelectTick={handleSelectTick}
        />
      </div>

      {/* Tablet / desktop (md+): both silhouettes cleanly side-by-side. */}
      <div className="hidden grid-cols-2 gap-4 md:grid">
        <TickBodySvg
          side="front"
          ticks={ticks}
          selectedTickId={selectedTickId}
          pendingPin={pendingPin}
          interactive={interactive}
          onPlacePin={onPlacePin}
          onSelectTick={handleSelectTick}
        />
        <TickBodySvg
          side="back"
          ticks={ticks}
          selectedTickId={selectedTickId}
          pendingPin={pendingPin}
          interactive={interactive}
          onPlacePin={onPlacePin}
          onSelectTick={handleSelectTick}
        />
      </div>

      {/* Tappable numbered Tick list below the SVG (handles overlapping pins + cancelled sequence numbers). */}
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
          {t('log.tick.listHeading', { count: activeTicks.length })}
        </h3>

        {activeTicks.length === 0 ? (
          <p className="rounded-2xl border border-border-subtle bg-muted/40 px-3.5 py-3 text-sm text-muted-foreground">
            {t('log.tick.noTicksForParticipant')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {activeTicks.map((tick) => {
              const isSelected = tick.id === selectedTickId;
              const cancelledBefore = cancelledTickNumbersBefore(tick.sequenceNumber, ticks);
              const foundByName = formatHealthLogActor(tick.foundBy);
              const removalVariant =
                tick.removalStatus === 'removed_whole'
                  ? 'success'
                  : tick.removalStatus === 'head_left'
                    ? 'warning'
                    : 'danger';
              const heading =
                cancelledBefore.length > 0
                  ? t('log.tick.titleWithCancelled', {
                      number: tick.sequenceNumber,
                      cancelled: cancelledBefore.join(', '),
                    })
                  : t('log.tick.title', { number: tick.sequenceNumber });

              return (
                <li
                  key={tick.id}
                  className={cn(
                    'flex flex-col gap-2 rounded-2xl border p-3 transition-colors',
                    isSelected ? 'border-brand bg-brand-soft' : 'border-border bg-card',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectTick(tick.id)}
                      className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
                    >
                      <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive text-xs font-extrabold text-primary-foreground">
                        {tick.sequenceNumber}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm font-bold">{heading}</span>
                        <span className="text-xs text-muted-foreground">
                          {foundByName === null
                            ? t('log.tick.foundAt', { date: czechDateTime(tick.foundAt) })
                            : t('log.tick.foundByAt', { date: czechDateTime(tick.foundAt), author: foundByName })}
                        </span>
                        {tick.note === null ? null : (
                          <span className="mt-0.5 text-sm whitespace-pre-wrap">{tick.note}</span>
                        )}
                      </span>
                    </button>

                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      <Badge variant={removalVariant}>{t(`log.tick.removal.${tick.removalStatus}`)}</Badge>
                      <Badge variant="neutral">{t(`log.tick.sides.${tick.side}`)}</Badge>
                    </div>
                  </div>

                  {canWrite && onCancelTick !== undefined ? (
                    <div className="flex justify-end border-t border-border-subtle pt-2">
                      <Button type="button" variant="ghost" size="sm" onClick={() => onCancelTick(tick)}>
                        <BanIcon aria-hidden="true" className="size-3.5" />
                        {t('log.actions.cancel')}
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {cancelledTicks.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {t('log.tick.cancelledSummary', {
              numbers: cancelledTicks.map((tick) => tick.sequenceNumber).join(', '),
            })}
          </p>
        ) : null}
      </div>
    </div>
  );
}
