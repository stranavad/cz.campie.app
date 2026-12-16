import { useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { ParticipantTickEntry, TickSide } from '@repo/schema/health';

import { cn } from '@/lib/utils';

export interface PendingTickPin {
  readonly side: TickSide;
  readonly xPct: number;
  readonly yPct: number;
  readonly sequenceNumber: number;
}

interface TickBodySvgProps {
  side: TickSide;
  ticks: readonly ParticipantTickEntry[];
  selectedTickId?: string | null;
  pendingPin?: PendingTickPin | null;
  interactive?: boolean;
  onPlacePin?: (side: TickSide, xPct: number, yPct: number) => void;
  onSelectTick?: (tickId: string) => void;
}

const BODY_OUTLINE_PATH =
  'M 90 74 C 82 77 70 80 62 86 C 53 93 48 112 44 136 L 35 190 C 33 198 29 208 31 216 C 33 222 39 224 43 218 L 49 202 L 60 144 C 62 134 65 128 67 126 L 70 166 C 70 176 66 192 65 206 C 64 226 67 264 69 294 L 72 362 L 62 378 C 59 383 62 387 69 387 L 85 385 C 89 384 90 379 90 370 L 94 294 L 99 228 C 100 224 100 224 101 228 L 106 294 L 110 370 C 110 379 111 384 115 385 L 131 387 C 138 387 141 383 138 378 L 128 362 L 131 294 C 133 264 136 226 135 206 C 134 192 130 176 130 166 L 133 126 C 135 128 138 134 140 144 L 151 202 L 157 218 C 161 224 167 222 169 216 C 171 208 167 198 165 190 L 156 136 C 152 112 147 93 138 86 C 130 80 118 77 110 74 Z';

function clampPct(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

// Crisp vector SVG body silhouette (front or back) using only semantic theme tokens so light and dark
// themes render cleanly at any DPI without raster assets.
export function TickBodySvg({
  side,
  ticks,
  selectedTickId = null,
  pendingPin = null,
  interactive = false,
  onPlacePin,
  onSelectTick,
}: TickBodySvgProps) {
  const { t } = useTranslation('health');
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const sideTicks = ticks.filter((tick) => tick.cancelledAt === null && tick.side === side);
  const showPending = pendingPin !== null && pendingPin.side === side;

  function handleInteractiveClick(event: MouseEvent<HTMLButtonElement>) {
    if (onPlacePin === undefined || buttonRef.current === null) {
      return;
    }

    // Keyboard activation (Enter/Space) reports detail === 0: place a default pin on the torso if none is
    // placed on this side yet so keyboard users can place and nudge with arrow keys.
    if (event.detail === 0) {
      if (!showPending) {
        onPlacePin(side, 50, 45);
      }

      return;
    }

    const rect = buttonRef.current.getBoundingClientRect();

    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const xPct = clampPct(((event.clientX - rect.left) / rect.width) * 100);
    const yPct = clampPct(((event.clientY - rect.top) / rect.height) * 100);

    onPlacePin(side, xPct, yPct);
  }

  function handleInteractiveKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (onPlacePin === undefined) {
      return;
    }

    const step = event.shiftKey ? 1 : 5;
    const baseX = showPending ? pendingPin.xPct : 50;
    const baseY = showPending ? pendingPin.yPct : 45;

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        onPlacePin(side, clampPct(baseX - step), baseY);
        break;
      case 'ArrowRight':
        event.preventDefault();
        onPlacePin(side, clampPct(baseX + step), baseY);
        break;
      case 'ArrowUp':
        event.preventDefault();
        onPlacePin(side, baseX, clampPct(baseY - step));
        break;
      case 'ArrowDown':
        event.preventDefault();
        onPlacePin(side, baseX, clampPct(baseY + step));
        break;
      default:
        break;
    }
  }

  const silhouette = (
    <svg viewBox="0 0 200 400" aria-hidden="true" className="pointer-events-none size-full">
      {/* Head and neck */}
      <ellipse cx="100" cy="40" rx="20" ry="24" className="fill-muted stroke-input" strokeWidth="2" />
      <path d="M 90 61 L 90 76 L 110 76 L 110 61" className="fill-muted stroke-input" strokeWidth="2" />

      {/* Body outline */}
      <path
        d={BODY_OUTLINE_PATH}
        className="fill-muted stroke-input"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Subtle anatomical cues to distinguish front vs back immediately */}
      {side === 'front' ? (
        <g className="fill-none stroke-subtle-foreground/45" strokeWidth="1.5" strokeLinecap="round">
          {/* Collarbones */}
          <path d="M 76 93 Q 100 100 124 93" />
          {/* Subtle torso centre and navel */}
          <circle cx="100" cy="178" r="2" className="fill-subtle-foreground/45" />
          {/* Kneecaps */}
          <path d="M 75 292 Q 82 287 89 292" />
          <path d="M 111 292 Q 118 287 125 292" />
        </g>
      ) : (
        <g className="fill-none stroke-subtle-foreground/45" strokeWidth="1.5" strokeLinecap="round">
          {/* Back of head contour */}
          <path d="M 83 34 Q 100 22 117 34" />
          {/* Spine line */}
          <path d="M 100 84 L 100 198" strokeDasharray="3 4" />
          {/* Shoulder blades */}
          <path d="M 74 102 Q 84 120 92 132" />
          <path d="M 126 102 Q 116 120 108 132" />
          {/* Gluteal fold and back of knees */}
          <path d="M 76 208 Q 100 218 124 208" />
          <path d="M 75 294 L 89 294" />
          <path d="M 111 294 L 125 294" />
        </g>
      )}
    </svg>
  );

  const pendingMarker = showPending ? (
    <span
      aria-label={t('log.tick.pendingPinAria', { number: pendingPin.sequenceNumber })}
      style={{ left: `${pendingPin.xPct}%`, top: `${pendingPin.yPct}%` }}
      className="pointer-events-none absolute z-30 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-card bg-brand text-xs font-extrabold text-brand-foreground ring-4 ring-brand/30"
    >
      {pendingPin.sequenceNumber}
    </span>
  ) : null;

  const surfaceClass =
    'relative aspect-[1/2] w-full max-w-[21rem] overflow-hidden rounded-2xl border border-border bg-card select-none';

  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
        {t(`log.tick.sides.${side}`)}
      </span>

      {interactive ? (
        <button
          ref={buttonRef}
          type="button"
          aria-label={t(`log.tick.svgInteractiveAria.${side}`)}
          onClick={handleInteractiveClick}
          onKeyDown={handleInteractiveKeyDown}
          className={cn(surfaceClass, 'block cursor-crosshair p-0 touch-manipulation hover:border-ring')}
        >
          {silhouette}

          {/* Existing active pins stay visible as non-blocking markers so new pins can be placed right beside them. */}
          {sideTicks.map((tick) => (
            <span
              key={tick.id}
              aria-hidden="true"
              style={{ left: `${tick.xPct}%`, top: `${tick.yPct}%` }}
              className={cn(
                'pointer-events-none absolute z-10 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-card bg-destructive text-xs font-extrabold text-primary-foreground',
                showPending ? 'opacity-70' : undefined,
              )}
            >
              {tick.sequenceNumber}
            </span>
          ))}

          {pendingMarker}
        </button>
      ) : (
        <section aria-label={t(`log.tick.svgAria.${side}`)} className={surfaceClass}>
          {silhouette}

          {/* Existing active numbered Tick pins (tappable in read-only map view) */}
          {sideTicks.map((tick) => {
            const isSelected = tick.id === selectedTickId;

            return (
              <button
                key={tick.id}
                type="button"
                aria-label={t('log.tick.pinAria', {
                  number: tick.sequenceNumber,
                  side: t(`log.tick.sides.${tick.side}`),
                })}
                style={{ left: `${tick.xPct}%`, top: `${tick.yPct}%` }}
                onClick={() => onSelectTick?.(tick.id)}
                className={cn(
                  'absolute flex size-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-2 border-card bg-destructive text-xs font-extrabold text-primary-foreground transition-transform',
                  isSelected ? 'z-20 scale-125 ring-2 ring-ring' : 'z-10 hover:scale-110',
                )}
              >
                {tick.sequenceNumber}
              </button>
            );
          })}

          {pendingMarker}
        </section>
      )}
    </div>
  );
}
