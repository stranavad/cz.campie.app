import { useTranslation } from 'react-i18next';

import { calculateOddilStats, type OddilParticipant } from '@repo/schema/oddily';

interface OddilStatsBarProps {
  members: readonly OddilParticipant[];
}

export function OddilStatsBar({ members }: OddilStatsBarProps) {
  const { t } = useTranslation('oddily');
  const stats = calculateOddilStats(members);
  const genderText =
    stats.unknownGender > 0
      ? t('stats.genderSplitUnknown', { boys: stats.boys, girls: stats.girls, unknown: stats.unknownGender })
      : t('stats.genderSplit', { boys: stats.boys, girls: stats.girls });
  const ageRangeText =
    stats.minAge === null || stats.maxAge === null
      ? t('stats.ageUnknown')
      : stats.minAge === stats.maxAge
        ? t('detail.age', { count: stats.minAge })
        : t('stats.ageRange', { min: stats.minAge, max: stats.maxAge });
  const avgText =
    stats.averageAge === null
      ? null
      : t('stats.ageAverage', {
          avg: stats.averageAge.toLocaleString('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
        });

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
      <span className="font-medium text-foreground">{genderText}</span>
      <span>{ageRangeText}</span>
      {avgText === null ? null : <span>{avgText}</span>}
    </div>
  );
}
