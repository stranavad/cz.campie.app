import { cn } from '@/lib/utils';

interface StatTileProps {
  // "Zaplaceno celé", "Vybráno".
  label: string;
  // The figure, already formatted ("24", "186 400 Kč").
  value: string;
  className?: string;
}

// One figure with its caption, in a row of key numbers (the overview's hero card). Sits on a tinted or
// muted surface, so it has no border of its own.
export function StatTile({ label, value, className }: StatTileProps) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5 rounded-2xl bg-card px-3.5 py-3 sm:px-4.5 sm:py-4', className)}>
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <span className="truncate font-display text-2xl leading-tight font-bold tabular-nums sm:text-[30px]">
        {value}
      </span>
    </div>
  );
}
