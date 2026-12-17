import { useTranslation } from 'react-i18next';

import type { ConsentSummary } from '@repo/schema/consents';
import { czechDateTime } from '@repo/schema/shared';

import { Badge } from '@/components/ui/badge';
import { Meter } from '@/components/ui/meter';
import { cn } from '@/lib/utils';

interface ConsentCardProps {
  consent: ConsentSummary;
  isSelected?: boolean;
  onOpen?: () => void;
}

// One Consent's summary: title, latest version, withdrawable status and signed progress.
export function ConsentCard({ consent, isSelected = false, onOpen }: ConsentCardProps) {
  const { t } = useTranslation('camps');
  const isClickable = onOpen !== undefined;

  const header = (
    <>
      <span className="font-display text-lg leading-tight font-bold break-words">{consent.title}</span>
      <span className="text-[13px] text-muted-foreground">
        {t('consents.publishedVersionOf', { version: consent.version, date: czechDateTime(consent.publishedAt) })}
      </span>
      {consent.withdrawable ? <Badge variant="neutral">{t('consents.withdrawableShort')}</Badge> : null}
    </>
  );

  return (
    <div
      className={cn(
        'relative flex flex-col gap-3 rounded-2xl border border-border bg-card px-4.5 py-4 transition-colors',
        isClickable &&
          'hover:bg-muted has-aria-pressed:border-foreground has-aria-pressed:ring-1 has-aria-pressed:ring-foreground',
      )}
    >
      {isClickable ? (
        // The button stretches over the whole card; the meter sits beside it, as a button holds no meter.
        <button
          type="button"
          aria-pressed={isSelected}
          className="flex cursor-pointer flex-col items-start gap-2 text-left after:absolute after:inset-0 after:rounded-2xl"
          onClick={onOpen}
        >
          {header}
        </button>
      ) : (
        <div className="flex flex-col items-start gap-2">{header}</div>
      )}
      {consent.progress === null ? null : (
        <Meter
          label={t('consents.signedLabel')}
          value={consent.progress.signed}
          // A Camp without children yet shows an empty bar.
          max={Math.max(consent.progress.registered, 1)}
          valueLabel={t('consents.signedOf', {
            signed: consent.progress.signed,
            count: consent.progress.registered,
          })}
          className="text-sm"
        />
      )}
    </div>
  );
}
