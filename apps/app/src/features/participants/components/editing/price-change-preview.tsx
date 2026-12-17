import { useTranslation } from 'react-i18next';

import type { PriceChange } from '@repo/schema/registrations';
import { czk } from '@repo/schema/shared';

import { cn } from '@/lib/utils';

interface PriceChangePreviewProps {
  change: PriceChange;
  isStale?: boolean;
}

// The price lines a change of answers or a new child would add, shown live before saving.
export function PriceChangePreview({ change, isStale = false }: PriceChangePreviewProps) {
  const { t } = useTranslation('participants');

  return (
    <div
      aria-busy={isStale}
      className={cn('flex flex-col gap-1 rounded-2xl bg-muted p-3 text-sm transition-opacity', isStale && 'opacity-60')}
    >
      <p className="font-semibold">{t('edit.priceChange')}</p>
      {change.lines.map((line, index) => (
        <p key={index} className="tabular-nums">
          {t('edit.line', { label: line.label ?? t(`edit.kinds.${line.kind}`), amount: czk(line.amount) })}
        </p>
      ))}
    </div>
  );
}
